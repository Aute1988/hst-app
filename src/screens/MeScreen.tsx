/**
 * 我的页 —— 对应原型 `组件/我的/24_个人头部（未登录）.html`、`25_功能宫格.html`、
 * `26_主题色板.html`、`27_菜单列表.html`、`35_个人头部（已登录）.html`
 *
 * 结构：
 *   1. 头部：设置 / 消息 图标 + 用户信息（未登录 → 登录/注册）
 *   2. 运营轮播（4 张卡片 + 指示点）
 *   3. 功能宫格（8 宫格）
 *   4. 运营 Banner（用户需求 1：原「主题风格」卡片已删除，改为 banner 图）
 *   5. 菜单列表（4 项）+ 退出登录
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Image, StyleSheet, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme, useLightHeader } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { Block, MailButton, HeaderBackground } from '../components/ui';
import { Carousel, type CarouselItem } from '../components/carousel';
import { ScalePressable } from '../components/press';
import { useAppStore } from '../store/useAppStore';
import {
  设置,
  资产,
  账户中心,
  转入资金,
  转出资金,
  资金转换,
  交易权限,
  订单,
  在线客服,
} from '../icons/generated';
import { FEATURE_ROUTES } from '../navigation/featureRoutes';
import { useAccountGuard } from '../hooks/useAccountGuard';
import { useToast } from '../components/toast';
import { openCustomerService } from '../utils/customerService';
import { ConfirmDialog } from '../components/confirmDialog';
import { openProgress } from '../utils/openProgress';
import { isAuditMode } from '../utils/audit';
import { clearTokens } from '../hooks/useSession';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';
import { TABBAR_CONTENT_PADDING } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * 开户市场文案 —— ⚠️ 用户需求（本轮）：**没有「综合账户」**，
 *   只能开 A股 / 港股 / 美股 之一。
 */
const ACCOUNT_TYPE_LABEL: Record<'cn' | 'hk' | 'us', string> = {
  cn: 'A股账户',
  hk: '港股账户',
  us: '美股账户',
};

/**
 * 功能宫格 —— 对应原型 `20261106.html` L1655 的 `ME_GRID`：
 *   我的资产  账户中心  资金存入  资金提取
 *   资金转换  交易权限  我的订单  在线客服
 *
 * ⚠️ 原型 L1666：菜单列表中新增「**活动中心**」（在「资金记录」与「帮助中心」之间），
 *    故宫格中的「活动中心」已被「交易权限」替换（总数仍为 8 项）。
 *
 * ⚠️ 用户需求（2026-11-08）：「活动中心」入口**已在菜单列表中屏蔽**（仅隐藏入口，
 *    页面与路由保留）。
 *
 * ⭐ **2026-11-19 用户需求** —— 「我的资金」文案改为「**我的资产**」
 *    （与「资产」Tab 页标题一致）。
 */
const GRID = [
  { label: '我的资产', icon: 资产 },
  { label: '账户中心', icon: 账户中心 },
  { label: '资金存入', icon: 转入资金 },
  { label: '资金提取', icon: 转出资金 },
  { label: '资金转换', icon: 资金转换 },
  { label: '交易权限', icon: 交易权限 },
  { label: '我的订单', icon: 订单 },
  { label: '在线客服', icon: 在线客服 },
];

/**
 * 需要**已开户**才能进入的宫格项 —— 对应原型 `needAcct()`。
 *
 * 原型中：
 *   `F.转入资金` / `F.转出资金` / `F.资金转换` / `F.货币兑换` / `F.资产账户`
 *   均以 `if(!needAcct())return;` 开头。
 * 而 `F.资产` / `F.订单` 只判 `needLogin()`。
 */
const ACCOUNT_REQUIRED_GRID = new Set([
  '资金存入',
  '资金提取',
  '资金转换',
  '账户中心',
]);

/**
 * ⚠️ 用户需求 6：「在线客服」**不需要登录 / 开户**即可使用。
 *
 * 原型依据（`20261102.html` L2349 / L2233）：
 * ```js
 * GI.在线客服 = GI.客服;
 * F.在线客服 = () => F.客服();
 * ...
 * F.客服 = () => { push(`<div class="nav">…在线客服…</div>…`) }
 * ```
 * ⇒ `F.客服` **没有任何 `needLogin()` / `needAcct()` 拦截**。
 *
 * ⚠️ **2026-11-19** —— 「在线客服」已改为**外链**（见下面的 `EXTERNAL_LINKS`），
 *    在守卫逻辑**之前**就 return 了 ⇒ 这条规则对「在线客服」已不生效，
 *    但保留作兜底（万一以后再加回 App 内客服页）。
 */
const NO_GUARD_GRID = new Set(['在线客服']);

/**
 * ⚠️⚠️ **2026-11-19 用户需求** —— 「在线客服」改为**打开系统浏览器**。
 *
 * 不再进 App 内的 `CustomerServiceScreen` 聊天页，
 * 改为 `Linking.openURL('https://www.xsklaa.cn/')` 唤起**设备本地浏览器**。
 *
 * ⇒ 因为是外链，**不需要**登录 / 开户（也就不再需要任何守卫）。
 */
const EXTERNAL_LINKS: Record<string, () => void> = {
  在线客服: () => openCustomerService(),
};

/**
 * ⚠️ **2026-11-12：静态运营轮播 `CAROUSELS` 已移除** ——
 * 轮播内容全部来自后端 `GET /content/banners?position=mine`
 * （实测返回「融资利率 / 策略精选 …」等真实运营位）。
 *
 * ⚠️ 之前写死的「开户即领 30 天免佣卡 / 首次入金送腾讯 1 股 / 瓜分 10 万奖金池」
 *    都是**演示文案**，不是真实活动。
 *
 * ⚠️ 轮播卡片约定（用户需求 3）：
 *   1. 轮播**不可点击** —— 不传 `onPress` 即可。
 *   2. **后台可自行上传图片** —— 每一项可加 `image: 'https://…/banner.jpg'`，
 *      配置后该卡片用图片铺底（图片上叠半透明遮罩保证文字可读）。
 */

export function MeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up } = useTheme();
  /** 浅色头部主题（white / gray / platinum） */
  const isLightHeader = useLightHeader();
  /** Toast（用于「已开户不可重复开户」提示） */
  const { showToast } = useToast();

  const user = useAppStore((s) => s.user);
  const account = useAppStore((s) => s.account);
  /**
   * ⚠️ 用户需求 3：退出登录后，底部第 3 个 Tab 的「资产」图标
   *    要**自动回归**为「开户」图标。
   *
   * 根因：这里原先只调 `setUser({ logged: false })` —— 只清了登录态，
   *    `account.opened` 仍是 `true` ⇒ `BottomTabBar` 的 `opened` prop
   *    依旧为 true ⇒ 底栏继续显示「资产」。
   *
   * 修复：改用 store 的 `logout()` —— 它会**同时**清空登录态
   *    并把 `account.opened` 置回 `false`。
   */
  const logout = useAppStore((s) => s.logout);

  /**
   * Banner 高度（px）—— 按原图 1170×288 等比换算。
   * 首次布局前用 `Math.round(372 * 288 / 1170)` 兜底（≈92）。
   */
  const [bannerH, setBannerH] = useState(92);

  /**
   * ⚠️ **后端接入** —— 运营轮播（`GET /content/banners?position=mine`）。
   *
   * ⚠️ 之前轮播内容是**前端写死的** `CAROUSELS`（4 张卡片）
   *   ⇒ 运营换活动必须发版。
   *
   * ⚠️ **2026-11-12：纯后端** —— 后端实测返回真实运营位（融资利率 / 策略精选 …），
   *    后端为空时**不再回填写死的演示轮播**（「开户即领 30 天免佣卡」是假活动）。
   */
  const [remoteBanners, setRemoteBanners] = useState<api.ApiBanner[]>([]);

  /**
   * ⚠️ **2026-11-14 P2-6** —— 退出登录二次确认弹窗可见性。
   */
  const [logoutVisible, setLogoutVisible] = useState(false);

  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content
      .fetchBanners('mine')
      .then((list) => {
        if (alive) setRemoteBanners(list ?? []);
      })
      .catch(() => {
        /* 未登录 / 网络失败 —— 保留静态兜底 */
      });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **纯后端（2026-11-12）** —— 轮播只用后端运营位，不再回退静态 `CAROUSELS`。
   *
   * ⚠️ 只取 `enabled` 的项，并按 `order` 升序。
   */
  const carouselItems = useMemo<Omit<CarouselItem, 'onPress'>[]>(() => {
    const enabled = remoteBanners
      .filter((b) => b.enabled !== false)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return enabled.map((b) => ({
      tag: b.tag ?? '',
      ico: b.ico ?? '',
      title: b.title ?? '',
      desc: b.desc ?? '',
      go: b.go ?? '',
      bg: (b.bg?.length ? b.bg : ['#2F6BFF', '#36D1FF']) as [string, string],
      image: b.image,
    }));
  }, [remoteBanners]);

  /**
   * ⚠️ 用户需求：机构码**只在注册时填写** ⇒ 登录后可能没有机构码，
   *    此时不要显示 '8888' 占位，直接省略前缀。
   *
   * ⭐ **BUG 修复（2026-11-14）** —— **优先显示昵称**。
   * 原代码硬编码 `${org} · ${phone||email}`，完全忽略了 `user.nickname`
   * ⇒ 用户在「设置」里改完昵称回到「我的」页看到的还是旧的手机号/邮箱前缀。
   * 原型 `nickName()`（`20261102.html` L2246）也是 `FS.nick || (org · email)`。
   *
   * ⚠️ **2026-11-18 上线前清理** —— 兜底值从 `'demo'` 改为 `'用户'`
   *    （`'demo'` 是明显的演示痕迹，线上不能出现）。
   */
  const displayName = user.logged
    ? user.nickname ||
      `${user.org ? `${user.org} · ` : ''}${user.phone || user.email?.split('@')[0] || '用户'}`
    : '登录 / 注册';
  const displaySub = user.logged
    ? account.opened
      ? `已开户 · ${ACCOUNT_TYPE_LABEL[account.accountType ?? 'cn']}${user.email ? ` ${maskEmail(user.email)}` : ''}`
      : /**
       * ⚠️ **2026-11-14** —— 实名**审核中**不要再显示「未开户 · 立即完成实名认证」
       *   （用户会以为没实名成功，反复提交 ⇒ 后端 `40302` 拒绝 ⇒ 死循环）。
       */
        account.auditStatus === 'pending'
        ? '实名审核中 · 通过后即可完成开户'
        : account.auditStatus === 'rejected'
          ? `实名未通过${account.auditRemark ? ` · ${account.auditRemark}` : ''} · 请重新提交`
          : '未开户 · 立即完成实名认证'
    : '使用邮箱登录 / 注册';

  /**
   * ⭐ **BUG 修复（2026-11-14）** —— 头像文字：
   * 原型 `avHtml()`（`20261102.html` L2377）：
   * `a.p!=null ? 预设字 : (nickName().replace(/^.*· /,'')[0]||'华')`
   * ⇒ **没设置过预设头像**时显示**昵称首字**，不是固定的 '华'。
   */
  const avatarIndex = user.avatar ?? 0;
  const AVATAR_CH = ['华', '牛', '稳', '金', '星', '投'];
  const avatarChar =
    user.avatar != null
      ? AVATAR_CH[avatarIndex] ?? '华'
      : (displayName.replace(/^.*· /, '')[0] || '华').toUpperCase();

  /** 开户进度（用户需求 2 / 4）—— 显示当前阶段并支持跳转到对应步骤 */
  const progress = openProgress(account);

  /**
   * 受限功能守卫 —— 对应原型 `needAcct()` / `needLogin()`。
   *
   * 原型中「我的」页宫格 / 轮播进入的资金类功能（转入资金 / 转出资金 /
   * 资金转换 / 资产账户）都先过 `needAcct()`；未开户时提示并跳去「开户」页。
   *
   * 级别对应：
   * - `login`  —— 我的资金 / 我的订单（原型 `F.资产` / `F.订单` 只判登录）
   * - `account` —— 资金存入 / 资金提取 / 资金转换 / 账户中心（原型判开户）
   *
   * ⚠️ 需求 14：未登录时点这些入口弹出的登录层，**底层「我的」页必须仍然可见**
   *    （原型是整页遮罩压暗，不是新开一个空白页）。
   *
   * 原型依据（`样式/components.css` L313-316）：
   * ```css
   * .mask{position:absolute;inset:0;background:rgba(0,0,0,.45);z-index:40;opacity:0;pointer-events:none;transition:.25s}
   * .mask.on{opacity:1;pointer-events:auto}
   * .sheet{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:16px 16px 0 0;z-index:41;transform:translateY(100%);transition:transform .28s}
   * .sheet.on{transform:none}
   * ```
   * `.mask` / `.sheet` 是**浮在 `#app` 之上的绝对定位兄弟节点**，
   * 原型的「我的」页 DOM（`.mgrid` / `.theme-card` / `.menu`）始终在 DOM 里，
   * 只是被 `rgba(0,0,0,.45)` 压暗（实测 `#FFFFFF → #8C8C8C`，即 ×0.55）。
   *
   * RN 侧对应实现（**只读引用，不改这些文件**）：
   * - `src/navigation/RootNavigator.tsx` L278-285：`Auth` 路由
   *   `presentation:'transparentModal'` + `contentStyle:{backgroundColor:'transparent'}`
   *   ⇒ `native-stack` 不会铺满不透明背景，底层 Tab 页继续渲染。
   * - `src/screens/AuthScreen.tsx` L465-472：`maskFill` 为
   *   `position:'absolute', inset:0, backgroundColor:'rgba(0,0,0,0.45)'`，
   *   与原型 `.mask` 的 `inset:0 / rgba(0,0,0,.45)` 一致。
   *
   * 实测（CDP，390×844@2x，浅色主题）：
   *   头部白底   `#FFFFFF → #8C8C8C`（= 255×0.55）
   *   用户信息卡 `#F3F4F6 → #858687`（= 243×0.55）
   *   遮罩覆盖率 CSS y0-309 段 100%，底部由登录层 `.sheet` 覆盖
   *   ⇒ 底层「我的」页内容仍在 DOM 且被压暗，与原型一致。
   */
  const guardLogin = useAccountGuard('login');
  const guardAccount = useAccountGuard('account');

  /**
   * ⚠️ 用户需求 3：轮播图**改为不可点击**
   * —— 原先这里有 `CAROUSEL_ACTIONS`（新人专享 → 开户 / 入金有礼 → 资金存入 /
   *   新股申购季 → 新股IPO / 交易大赛 → 活动），现已全部移除：
   *   轮播只作运营展示，**不响应点击**，`Carousel` 渲染为静态 `View`。
   *
   * 图片由**后台自行上传**（见 `CarouselItem.image` 字段）：
   *   给 `CAROUSELS` 的某一项配置 `image: 'https://…/banner.jpg'` 即可铺底显示。
   */

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + TABBAR_CONTENT_PADDING }}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        {/* ---------------- 头部 ---------------- */}
        {/**
         * 原型 `components.css` L538：`.hd,.me-hd,.statusbar{ background:var(--grid),var(--hd-bg) }`
         * L353：`.hd:before,.me-hd:before{ right:-60px; top:-90px; 220×220 径向光球，opacity .35 }`
         * L416：`.me-hd{ padding-top:16px }`
         * L604：白色主题隐藏光球。
         *
         * —— RN 原实现是**纯色卡片背景**，与原型差距明显（P0）。
         */}
        <HeaderBackground style={st.meHd}>
          {/**
           * ⚠️ 用户需求 3：「我的」页上方留白
           *   —— 参考其他主 Tab 页的顶部留白。
           *   市场页头部 `.hd{ padding:6px 16px 0 }` + `.hd-top{height:40px}`
           *   ⇒ 标题文字视觉顶部约在 **13px**（40px 行内垂直居中后）。
           *   这里原本是 `insets.top + 6`（顶部只有 6px，明显偏上、留白不足），
           *   现统一到 **13px**，与其它页面一致。
           */}
          <View style={{ paddingTop: insets.top + 13 }}>
            {/**
             * ⚠️ 用户需求 8：右上角「设置 / 信息」两个图标的**顶部**
             *   要与**头像圆顶的切线平行**（即与头像顶部齐平）。
             *
             * 实现方式：把图标行从「独立的一行」改为**绝对定位**，
             *   顶部锚定到头像所在行的顶端（`top: 32` = 头像行的起始位置），
             *   右侧仍靠边（`right: 16`）。
             */}
            <View style={st.meHeadWrap}>
              <View style={st.headerIcons}>
                {/**
                 * 原型 `组件/我的/24_个人头部（未登录）.html`：
                 *   `<span onclick="openFeat('设置')">${GI.设置...}</span>`
                 * —— 右上角是**设置**齿轮（32×32 12 齿），不是六边形 Gear。
                 * 调色板（Palette）只在市场/自选/动态页头部。
                 */}
                <ScalePressable
                  onPress={() => navigation.navigate('Settings')}
                  scale={0.88}
                  duration={150}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="设置"
                >
                  <设置 size={24} color={isLightHeader ? colors.t1 : '#FFFFFF'} />
                </ScalePressable>
                <MailButton
                  size={24}
                  color={isLightHeader ? colors.t1 : '#FFFFFF'}
                  onPress={() => navigation.navigate('Messages')}
                />
              </View>
              <ScalePressable
                /**
                 * 原型 `index.html` `renderMe()` L1439：
                 *   `.me-u` 的 onclick = 已登录 ? `openFeat('设置')` : `openLogin()`
                 * → 头像点击进入「设置」页（原型在设置页内提供头像 / 昵称编辑），
                 *   未登录则拉起登录弹层。「我的」页本身没有头像 / 昵称 / 分享入口。
                 */
                onPress={() =>
                  user.logged ? navigation.navigate('Settings') : navigation.navigate('Auth')
                }
                scale={0.99}
                duration={120}
                style={st.meUser}
              >
              {/**
               * 原型 `components.css` L418：`#app[data-theme=dark] .me-u .av{ background:rgba(255,255,255,.18);
               *                                     border:1px solid rgba(255,255,255,.3) }`
               * L607（浅色主题）：`background:var(--tint); border-color:rgba(0,0,0,.06)`
               * L235：未登录头像底 `#FFD9A6`。
               */}
              <View
                style={[
                  st.avatar,
                  {
                    backgroundColor: user.logged
                      ? isLightHeader
                        ? colors.tint
                        : 'rgba(255,255,255,0.18)'
                      : colors.tint,
                    borderWidth: 1,
                    borderColor: isLightHeader ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.3)',
                    overflow: 'hidden',
                  },
                ]}
              >
                {/**
                 * ⚠️ **自定义图片头像**（2026-11-14）——
                 *    后端 `PUT /user/profile/avatar` 只认索引 `0~5`，
                 *    图片头像走本地持久化 ⇒ 有 `avatarUrl` 时优先渲染图片。
                 */}
                {user.logged && user.avatarUrl ? (
                  <Image source={{ uri: user.avatarUrl }} style={st.avatarImg} />
                ) : (
                  <Text
                    style={[
                      st.avatarText,
                      { color: user.logged ? (isLightHeader ? colors.ac : '#FFFFFF') : colors.ac, fontSize: 25 },
                    ]}
                  >
                    {user.logged ? avatarChar : '?'}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1 }}>
                {/**
                 * 原型 L605：`#app:is([data-theme=white],[data-theme=gray],[data-theme=platinum]) .me-u b{ color:#1B1F2A }`
                 * L606：`... .me-u small{ color:#7A8394 }`
                 * 深色主题（L417）：`b` 白字、`small` `rgba(255,255,255,.7)`。
                 */}
                <Text
                  style={[
                    st.meName,
                    { color: isLightHeader ? '#1B1F2A' : '#FFFFFF', fontSize: 17 * fontScale },
                  ]}
                >
                  {displayName}
                </Text>
                <Text
                  style={[
                    st.meSub,
                    {
                      color: isLightHeader ? '#7A8394' : 'rgba(255,255,255,0.7)',
                      fontSize: 12 * fontScale,
                    },
                  ]}
                >
                  {displaySub}
                </Text>
              </View>
              {!user.logged ? (
                /** 原型 L503 右侧箭头 `color:#ccc; font-size:22px` */
                <Text style={{ color: '#CCCCCC', fontSize: 22 }}>›</Text>
              ) : null}
            </ScalePressable>
            </View>
          </View>

          {/**
           * 运营轮播 —— 原型 `index.html` `renderMe()` L1441：
           *   `<div class="me-hd"> … <div class="me-u">…</div> ${carHtml()} </div>`
           * → **轮播在 `.me-hd` 内部**，与登录/注册区共用同一块渐变头部背景
           *   （`components.css` L538 `.hd,.me-hd,.statusbar{ background:var(--grid),var(--hd-bg) }`）。
           *
           * RN 原实现把 `Carousel` 放在 `HeaderBackground` **外面**，
           * 导致轮播是「浮在卡片背景上的独立块」，与头部不共用渐变 —— 已修正为内嵌。
           *
           * ⚠️ 用户需求 3：轮播图**改为不可点击**
           *   —— 不再传 `onPress`，`Carousel` 会渲染成静态 `View`（不可按压、无跳页）。
           *   同时 `CarouselItem.image` 支持**后台自行上传图片**
           *   （配置了图片地址就用图片铺底，未配置则保持渐变背景）。
           *
           * ⚠️ **2026-11-15 用户需求** —— 轮播图**高度写死 138**（宽度不变，仍由
           *   `inset` + 屏宽决定）。运营位上传的是 7680×2383 的横幅图，
           *   112 太扁会裁掉上下内容 ⇒ 放大到 138 让画面更完整。
           */}
          <Carousel inset={16} height={138} items={carouselItems} />
        </HeaderBackground>

        {/* ---------------- 功能宫格 ---------------- */}
        <Block>
          {/**
           * ⚠️ 原型 `.mgrid` 的每一项也是 `.gi`（与市场页 8 宫格**同一个类**）：
           *   `components.css` L793 `#app .gi{ gap:9px; font-size:12.5px; color:#2A2E37; font-weight:400 }`
           *   `components.css` L794 `#app[data-theme=dark] .gi{ color:#C9D6EA }`
           *   `components.css` L795 `#app .gi svg.ic2{ width:30px; height:30px; ... }`
           *
           * ⇒ 图标色 `--icink`（浅色 `#14171F` / 暗夜 `#E8EDF5`），
           *   文字色 `#2A2E37` / `#C9D6EA`。
           *   原 RN 侧用的是 `colors.ac`（图标）+ `colors.t1`（文字），
           *   **与市场页宫格配色不一致** → 改为复用同一个 `GridIcon` 组件。
           */}
          <View style={st.grid}>
            {GRID.map((item) => {
              const Icon = item.icon;
              const route = FEATURE_ROUTES[item.label];
              /**
               * 受限功能拦截（对应原型 `needAcct()`）：
               *   - 资金存入 / 资金提取 / 资金转换 / 账户中心 → 需已开户
               *   - 我的资金 / 我的订单 → 仅需登录
               */
              const requiresAccount = ACCOUNT_REQUIRED_GRID.has(item.label);
              /**
               * ⚠️ 用户需求 6：「在线客服」**免登录** —— 直接进页面，不走任何守卫。
               */
              const noGuard = NO_GUARD_GRID.has(item.label);
              return (
                <ScalePressable
                  key={item.label}
                  scale={0.94}
                  duration={150}
                  onPress={() => {
                    /**
                     * ⚠️⚠️ **2026-11-19** —— 「在线客服」是**外链**，
                     * 直接 `Linking.openURL` 唤起系统浏览器，不进 App 内页面。
                     */
                    const external = EXTERNAL_LINKS[item.label];
                    if (external) {
                      external();
                      return;
                    }
                    const go = () =>
                      route
                        ? navigation.navigate(route as never)
                        : navigation.navigate('Feature', { name: item.label });
                    /**
                     * 需求 14：未登录时 `guardLogin` / `guardAccount` 走
                     * `navigation.navigate('Auth')`，而 `Auth` 是
                     * `transparentModal` + 透明 `contentStyle`，
                     * 因此**底层「我的」页继续可见**，只被 `.mask` 压暗。
                     * 原型依据：`样式/components.css` L313 `.mask{inset:0;background:rgba(0,0,0,.45);z-index:40}`
                     * —— 遮罩是浮层，不是新页面。
                     */
                    if (noGuard) {
                      go();
                      return;
                    }
                    if (requiresAccount) guardAccount(go);
                    else guardLogin(go);
                  }}
                  style={st.gridItem}
                >
                  <Icon size={30} color={colors.isDark ? '#E8EDF5' : '#14171F'} />
                  <Text
                    style={[
                      st.gridLabel,
                      {
                        color: colors.isDark ? '#C9D6EA' : '#2A2E37',
                        fontSize: 12.5 * fontScale,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>
        </Block>

        {/**
         * ---------------- 运营 Banner ----------------
         *
         * ⚠️ 用户需求 1：原「主题风格」卡片**删除**，
         *    改为在此位置展示工作区的 `banner.png`。
         *
         * 原主题风格卡片（`.theme-card`）的切换入口已迁移到
         * 「我的 → 设置 → 主题风格」（`SettingsScreen`），此处不再重复。
         *
         * 原图 1170×288（≈4.06:1）。
         * ⚠️ RN 的 `aspectRatio` 在 `<Image>` 上跨端表现不一致（Web 会退化成图片原始高度），
         *    故这里用 `onLayout` 拿到容器宽度后**显式算高度**（`w / (1170/288)`），
         *    保证任何平台都是等比缩放、不变形。
         */}
        <Block style={st.bannerBlock}>
          <View
            style={st.bannerBox}
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              const h = Math.round((w * 288) / 1170);
              if (w > 0 && h !== bannerH) setBannerH(h);
            }}
          >
            <Image
              source={BANNER_IMAGE}
              style={[st.bannerImage, { height: bannerH }]}
              resizeMode="cover"
              accessibilityLabel="华盛通运营 banner"
            />
          </View>
        </Block>

        {/* ---------------- 菜单 ---------------- */}
        <Block>
          {[
            {
              label: '开户进度',
              /**
               * ⚠️ 用户需求 2 / 4：显示**当前阶段**而不只是「未开户 / 已完成」。
               *   已完成实名认证 → 显示「银行卡绑定」；
               *   未开始 → 显示「实名认证」；全部完成 → 「已完成」。
               */
              value: progress.status === '已完成' ? progress.status : progress.label,
              action: 'open',
            },
            {
              /**
               * ⚠️ 用户需求 2：原来的「我的订单」改为「**资金记录**」——
               *    内容 = **提现 + 充值的所有记录**（合并倒序）。
               *    交易订单仍在「功能宫格」的「我的订单」入口里。
               */
              label: '资金记录',
              value: '',
              action: 'fundRecords',
            },
            /**
             * ⚠️ 用户需求（2026-11-08）：「**活动中心**」入口**已屏蔽**。
             *
             * 原型 `20261106.html` L1666 把它从功能宫格下移到菜单列表
             * （位置在「资金记录」与「帮助中心」之间），
             * 现按需求从菜单列表移除 ⇒ 页面 / 路由保留，仅隐藏入口。
             */
            { label: '帮助中心', value: '', action: 'help' },
            { label: '关于华盛通', value: 'v7.8.0', action: 'about' },
          ].map((m) => (
            <ScalePressable
              key={m.label}
              scale={0.99}
              duration={120}
              onPress={() => {
                if (m.action === 'open') {
                  /**
                   * ⚠️ 用户需求 8：**未登录时点「开户进度」应弹登录 / 注册弹窗**
                   *   （而不是直接跳进开户流程 —— 因为没登录就没法开户）。
                   *
                   * ⇒ 用 `guardLogin` 包裹：未登录 → `navigation.navigate('Auth')`
                   *   弹出邮箱登录 / 注册浮层（底层「我的」页仍可见，只被遮罩压暗）。
                   */
                  guardLogin(() => {
                    /**
                     * ⚠️ 用户需求 4：点击「开户进度」**直接跳到开户流程的当前步骤**
                     *   （如已完成实名认证 → 直接进入「填写银行卡」那一步）。
                     *
                     * ⚠️ 用户需求（本轮）：**开户只能开一次**
                     *   —— 已开户 ⇒ 不再进开户流程，改为提示并跳「交易权限」
                     *      （想开其他市场只能在那里申请）。
                     */
                    if (progress.done) {
                      showToast('您已完成开户，如需开通其他市场请前往「交易权限」申请');
                      navigation.navigate('TradePermission');
                    } else {
                      navigation.navigate('OpenAccount', { step: progress.step });
                    }
                  });
                } else if (m.action === 'orders') {
                  /**
                   * 原型 `F.订单` 只判 `needLogin()`（`20261102.html` L1990）。
                   *
                   * 需求 14：`needLogin()` = `openLogin()` + `toast('请先登录')`，
                   * 而原型的 `openLogin()` 只是把 `#mask`/`#sheet` 显示出来
                   * （`样式/components.css` L313-316），**并不会替换底层页面**，
                   * 所以「我的」页的背景必须保留、只被压暗。
                   * RN 侧 `Auth` 路由为 `transparentModal` + 透明 `contentStyle`，
                   * 行为与原型一致（实测 `#FFFFFF → #8C8C8C` = ×0.55）。
                   */
                  guardLogin(() => navigation.navigate('MyOrders'));
                } else if (m.action === 'fundRecords') {
                  /**
                   * ⚠️ 用户需求 2：「资金记录」= 提现 + 充值的所有记录。
                   *   同样需要登录（出入金流水是账户数据）。
                   */
                  guardLogin(() => navigation.navigate('FundOrders', { kind: 'all' }));
                } else if (m.action === 'help') {
                  navigation.navigate('HelpCenter');
                } else {
                  navigation.navigate('About');
                }
              }}
              style={[st.menuItem, { borderBottomColor: colors.line }]}
            >
              <Text style={[st.menuLabel, { color: colors.t1, fontSize: 14 * fontScale }]}>
                {m.label}
              </Text>
              <Text style={[st.menuValue, { color: colors.t3, fontSize: 14 * fontScale }]}>
                {m.value}
              </Text>
              <Text style={{ color: colors.t3, fontSize: 22 }}>›</Text>
            </ScalePressable>
          ))}
        </Block>

        {/* ---------------- 退出登录 ---------------- */}
        {user.logged && (
          <Block>
            <ScalePressable
              onPress={() => setLogoutVisible(true)}
              scale={0.98}
              duration={120}
              style={st.logout}
            >
              <Text style={[st.logoutText, { color: up, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                退出登录
              </Text>
            </ScalePressable>
          </Block>
        )}
      </ScrollView>

      {/* ---------------- 退出登录二次确认 ---------------- */}
      {/**
       * ⚠️ **2026-11-14 P2-6 修复** —— 退出登录必须**二次确认**。
       *
       * 之前点击「退出登录」**直接登出**，无任何提示
       *   ⇒ 资金类 App 误触即登出（用户反馈「明明还想看持仓，一碰就退出了」）。
       *
       * ⇒ 现在弹确认框：标题「确认退出登录？」+ 说明 + 确定 / 取消。
       *   取消按钮文案用「再想想」降低误触成本。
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
           * ⚠️ 用户需求 3：用 `logout()` 而不是 `setUser({ logged:false })`，
           *    否则 `account.opened` 不变 ⇒ 底栏「资产」图标不会回归「开户」。
           */
          /**
           * ⚠️ **后端接入** —— 先调 `POST /auth/logout` 注销服务端会话，
           *    再清本地状态（无论后端成败都清本地，保证用户能退出）。
           *
           * ⚠️ **2026-11-14 P0 修复** —— 必须调 `clearTokens()`：
           *   `api.auth.logout()` 只清了**内存**里的 token，
           *   `AsyncStorage` 里的 `hst.token` / `hst.refreshToken` 仍在
           *   ⇒ 重启 App 时 `useSessionBootstrap` 会**自动恢复会话**，
           *     用户明明点了「退出登录」，却又变成已登录状态。
           */
          try {
            await api.auth.logout();
          } catch {
            /* 后端不可用 ⇒ 仍清本地 */
          }
          await clearTokens();
          logout();
        }}
        onCancel={() => setLogoutVisible(false)}
      />
    </View>
  );
}

/** 邮箱脱敏：de***@hs.com */
function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  return `${name.slice(0, 2)}***@${domain}`;
}

/**
 * 运营 Banner —— 用户需求 1：
 * 原「主题风格」卡片删除后，在同一位置展示工作区的 `banner.png`。
 *
 * 图片 1170×288（≈4.06:1），按 `width: '100%'` + `aspectRatio` 等比缩放。
 */
const BANNER_IMAGE = require('../../assets/banner.png');

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 L416：`.me-hd{ padding-top:16px }` + L232 `padding:20px 16px 16px` */
  meHd: { paddingBottom: 16, overflow: 'hidden' },
  /**
   * 头部行容器（用户需求 8）
   *
   * ⚠️ 头像为 60×60 圆形；两个右上角图标的**顶部**要与头像圆顶切线平行。
   *   ⇒ 图标行绝对定位，`top` 锚定到头像行的起始（= 头像顶部），
   *     `right: 16` 保持与原型一致的边距。
   */
  meHeadWrap: { position: 'relative' },
  meTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  /**
   * 头部图标 —— 原型 `index.html:1041`：
   *   `<div style="display:flex;justify-content:flex-end;gap:18px;margin-bottom:8px">`
   * 即「我的」页头部图标间距为 **18px**（与 `.hd-icons` 的 16px 不同）。
   *
   * ⚠️ **必须 `zIndex` 提层**（用户反馈：点「信息」却打开了「设置」）：
   *   图标行是 `position:absolute`（叠在头像行之上），
   *   但**头像行 `meUser` 在 DOM 中排在其后**，在 Web 端会覆盖住绝对定位的图标，
   *   导致点击信封/齿轮实际命中的是头像的按压区（→ 跳转「设置」）。
   *   显式提升 `zIndex` 后，图标才能真正接收点击。
   */
  headerIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    position: 'absolute',
    top: 0,
    right: 16,
    zIndex: 10,
  },
  meUser: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16 },
  avatar: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  /** ⚠️ 自定义图片头像（2026-11-14）—— 铺满圆形容器 */
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { fontWeight: '700' },
  meName: { fontWeight: '600' },
  meSub: { marginTop: 4 },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 6,
    paddingVertical: 18,
    rowGap: 20,
  },
  gridItem: { width: '25%', alignItems: 'center', gap: 9 },
  gridLabel: { textAlign: 'center' },
  /**
   * 运营 Banner 容器（用户需求 1）
   *
   * 原「主题风格」卡片位置改为展示 `banner.png`。
   * `Block` 自带 `borderRadius:16` + `overflow:hidden`，
   * 这里只需去掉其内边距，让图片铺满。
   */
  bannerBlock: { padding: 0, overflow: 'hidden' },
  /**
   * Banner 图片 —— 原图 1170×288（≈4.06:1）。
   * 高度由 `onLayout` 动态计算（见 JSX 注释），保证等比不变形。
   */
  bannerBox: { width: '100%' },
  bannerImage: {
    width: '100%',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  menuLabel: {},
  menuValue: { marginLeft: 'auto', marginRight: 6 },
  logout: { alignItems: 'center', paddingVertical: 14 },
  logoutText: {},
});
