/**
 * 开户落地页 —— 对应原型 `20261102.html` 的 `.oa-landing`（新版 H5 视觉稿）
 *
 * 原型结构（容器宽度 `cqw` 单位，1cqw = 容器宽度 1%）：
 *   `.oa-landing`  position:relative; max-width:480px; min-height:172cqw; background:#fff
 *     `svg.bg`      744×744 渐变背景（橙 / 桃 / 光晕 / 白边），height:100cqw
 *     `.coin.l/r`   装饰金币（径向渐变 + 模糊）
 *     `.title`      「极速开户 / 投资全球」两行
 *     `.hero`       吉祥物场景图（1300×790）+ 悬浮箭头
 *     `.cta`        「立即开户」橙色按钮
 *     `.login`      「已有账户？立即登录」蓝色文字
 *     `.advisor`    「一键联系客服」胶囊 + 客服头像 + 箭头
 *     `.mask/.sheet` 专属服务顾问底部弹层
 *
 * ⚠️ 原型此前版本为 `.oa-hero`（540px 渐变 + 斜切白底 + `开户吉祥物` SVG），
 *    已被新版 `.oa-landing` 视觉稿替换 —— 本组件按新版实现。
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, Image, Modal, Pressable, Animated } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Stop, Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { ScalePressable } from './press';
import { useSheetSlide, useMaskFade, useOaEnter, useOaFloat, useOaDrift } from '../hooks/useAnimations';
import { ToastHost } from './toast';

const SCENE = require('../../assets/oa-scene.png');
const ARROW = require('../../assets/oa-arrow.png');

export function OpenAccountHero({
    /** 按钮点击（立即开户） */
  onPrimary,
  /** 登录链接点击 */
  onLogin,
  /** 登录链接文案（默认「已有账户？立即登录」） */
  loginLabel = '已有账户？立即登录',
  /**
   * 「一键联系客服」点击。
   *
   * ⚠️⚠️ **2026-11-19 用户需求** —— **弹出系统浏览器**打开客服官网
   *    `https://kf.threekefu.cn/?merchant=xiaobai`（不再跳 App 内的聊天页）。
   */
  onContactService,
  /** 是否撑满剩余高度（占满到屏幕底部） */
  fill = false,
  /**
   * 顶部安全区高度（状态栏 / 刘海）。
   *
   * ⚠️ 安卓 edge-to-edge：`.oa-landing` 是**满幅页**（原型 L1122-1128），
   *    橙色渐变 `.bg{ position:absolute; left:0; top:0; height:100cqw }`
   *    从页面**最顶端**开始 ⇒ 状态栏区域应该是**橙色**，
   *    不能是白色，否则顶部会多出一条与页面主体异色的带子。
   *
   *    实现：渐变保持 `top:0`（铺满含状态栏区），
   *    其余**内容**（标题 / 插画 / 按钮 / 链接 / 顾问）整体下移 `topInset`，
   *    避免被状态栏遮挡 —— 与原型 `.oa-landing` 满幅铺版的语义一致。
   */
  topInset = 0,
}: {
  onPrimary: () => void;
  onLogin: () => void;
  loginLabel?: string;
  onContactService?: () => void;
  fill?: boolean;
  topInset?: number;
}) {
  /** 容器宽度（用于把 cqw 换算成 px） */
  const [w, setW] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);

  /** 1cqw 对应的像素 */
  const q = w / 100;

  /**
   * ⚠️ 用户需求（本轮）：「橙色的地方应该在三分之一差不多，我们太大了」
   *
   * 原型 `.oa-landing .bg{ height:100cqw }` —— 橙色渐变背景的高度
   * **等于容器宽度**（390px 宽的屏 ⇒ 橙色区 390px 高 ≈ 屏幕的 46%），
   * 而不是拉满整个屏幕高度。
   *
   * 之前 `fill` 模式把背景拉满 `h`（844px）⇒ 橙色区占了整屏的 80%+，
   * 视觉上「橙色太大」。这里恢复原型的 `100cqw` 高度。
   *
   * 实测金标（390×844）：
   *   `.bg`      y=44,  h=390   （= 容器宽）
   *   `.cta`     y=501.5, h=45.6
   *   `.login`   y=555.7
   *   `.advisor` y=616.5
   */
  const bgH = w;

  /**
   * ⚠️ 用户需求（本轮）：开户页**要有动效**，按原型补齐。
   *
   * 原型 `20261102.html` 的动画清单：
   *   `.title`   → `enter .7s cubic-bezier(.2,.8,.2,1) both`
   *   `.scene`   → `enter .8s cubic-bezier(.2,.8,.2,1) both .1s`
   *   `.arrow`   → `float 3.2s ease-in-out infinite .9s`
   *   `.cta`     → `enter .8s cubic-bezier(.2,.8,.2,1) both .2s`
   *   `.login`   → `enter .8s cubic-bezier(.2,.8,.2,1) both .25s`
   *   `.advisor` → `enter .8s cubic-bezier(.2,.8,.2,1) both .3s`
   *   `.coin.l`  → `drift 6s ease-in-out infinite`
   *   `.coin.r`  → `drift 5s ease-in-out infinite -2s`
   */
  const enterTitle = useOaEnter(0, 700);
  const enterHero = useOaEnter(100, 800);
  const enterCta = useOaEnter(200, 800);
  const enterLogin = useOaEnter(250, 800);
  const enterAdvisor = useOaEnter(300, 800);
  /** 箭头高度（用于把 `-6%` 换算成像素） */
  const arrowH = (250 / 1300) * 70 * q;
  const floatArrow = useOaFloat(arrowH, 3200, 900);
  /** 金币漂移距离：原型 `-1.6cqw` */
  const driftL = useOaDrift(-1.6 * q, 6000, 0);
  const driftR = useOaDrift(-1.6 * q, 5000, 0);

  return (
    <View
      style={[
        st.root,
        fill && st.rootFill,
        { height: fill ? undefined : w > 0 ? w * 1.72 : 0 },
      ]}
      onLayout={(e) => {
        setW(e.nativeEvent.layout.width);
      }}
    >
      {w > 0 ? (
        <>
          {/* ---------------- `svg.bg` 渐变背景 ---------------- */}
          <Svg
            width={w}
            height={bgH}
            viewBox="0 0 744 744"
            preserveAspectRatio="none"
            style={st.bg}
          >
            <Defs>
              <LinearGradient id="oaLgOrange" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#ff6a12" />
                <Stop offset=".55" stopColor="#ff7d22" />
                <Stop offset="1" stopColor="#ff8a2e" />
              </LinearGradient>
              <RadialGradient id="oaLgGlow" cx=".72" cy=".42" r=".55">
                <Stop offset="0" stopColor="#ffa04d" stopOpacity=".55" />
                <Stop offset="1" stopColor="#ffa04d" stopOpacity="0" />
              </RadialGradient>
              <LinearGradient id="oaLgPeach" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#ffd2ad" />
                <Stop offset="1" stopColor="#ffffff" stopOpacity="0" />
              </LinearGradient>
              <LinearGradient id="oaLgEdge" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#fff" stopOpacity="0" />
                <Stop offset=".45" stopColor="#fff" stopOpacity=".55" />
                <Stop offset="1" stopColor="#fff" stopOpacity=".9" />
              </LinearGradient>
            </Defs>
            <Path
              d="M744 380 C640 420 520 468 400 518 C260 576 120 612 0 640 L0 700 C140 668 300 618 450 570 C580 530 680 500 744 486 Z"
              fill="url(#oaLgPeach)"
            />
            <Path d="M0 0 H744 V385 C640 424 520 472 400 522 C260 580 120 616 0 645 Z" fill="url(#oaLgOrange)" />
            <Path d="M0 0 H744 V385 C640 424 520 472 400 522 C260 580 120 616 0 645 Z" fill="url(#oaLgGlow)" />
            <Path
              d="M744 388 C640 427 520 475 400 525 C260 583 120 619 0 648"
              fill="none"
              stroke="url(#oaLgEdge)"
              strokeWidth={3}
            />
          </Svg>

          {/* ---------------- `.coin` 装饰金币 ---------------- */}
          {/**/}
          <Animated.View
            style={[
              st.coin,
              {
                position: 'absolute',
                left: -12 * q,
                top: 18 * q + topInset,
                width: 30 * q,
                height: 32 * q,
                borderRadius: 30 * q,
                opacity: 0.75,
                transform: [{ rotate: '-18deg' }, ...driftL.transform],
              },
            ]}
          >
            <Text style={[st.coinText, { fontSize: 15 * q }]}>$</Text>
          </Animated.View>
          <Animated.View
            style={[
              st.coin,
              {
                position: 'absolute',
                left: 84 * q,
                top: 15.5 * q + topInset,
                width: 15 * q,
                height: 18 * q,
                borderRadius: 15 * q,
                opacity: 0.85,
                transform: [{ rotate: '16deg' }, ...driftR.transform],
              },
            ]}
          >
            <Text style={[st.coinText, { fontSize: 8 * q }]}>$</Text>
          </Animated.View>

          {/* ---------------- `.title` 极速开户 / 投资全球 ---------------- */}
          {/**/}
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 0,
                right: 0,
                top: 14.6 * q + topInset,
              },
              enterTitle,
              st.title,
            ]}
          >
            <Text
              style={[
                st.titleText,
                {
                  fontSize: 12.8 * q,
                  lineHeight: 15.4 * q,
                  letterSpacing: 1.2 * q,
                  textShadowColor: 'rgba(196,70,0,0.25)',
                  textShadowOffset: { width: 0, height: 0.4 * q },
                  textShadowRadius: 1.2 * q,
                },
              ]}
            >
              极速开户
            </Text>
            <Text
              style={[
                st.titleText,
                {
                  fontSize: 12.8 * q,
                  lineHeight: 15.4 * q,
                  letterSpacing: 1.2 * q,
                  textShadowColor: 'rgba(196,70,0,0.25)',
                  textShadowOffset: { width: 0, height: 0.4 * q },
                  textShadowRadius: 1.2 * q,
                },
              ]}
            >
              投资全球
            </Text>
          </Animated.View>

          {/* `.hero` 吉祥物场景 + 箭头 */}
          {/*
            原型 `.oa-landing .scene,.arrow-wrap` 用 `enter .8s cubic-bezier(.2,.8,.2,1) both .1s`
            原型 `.oa-landing .arrow` 用 `float 3.2s ease-in-out infinite .9s`
            hero 与 arrow 是两个不同动画，故拆成两层：hero 走 enter，arrow 走 float。
          */}
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 15.2 * q,
                top: 54.7 * q + topInset,
                width: 70 * q,
                height: (70 * q * 790) / 1300,
                zIndex: 1,
              },
              enterHero,
            ]}
          >
            <Image source={SCENE} style={st.scene} resizeMode="contain" />
            <Animated.View
              style={[
                st.arrowWrap,
                {
                  left: (-5 / 1300) * 70 * q,
                  top: (155 / 790) * ((70 * q * 790) / 1300),
                  width: (250 / 1300) * 70 * q,
                },
                floatArrow,
              ]}
            >
              <Image source={ARROW} style={st.arrow} resizeMode="contain" />
            </Animated.View>
          </Animated.View>

          {/* `.cta` 立即开户 —— 原型用 `enter .8s cubic-bezier(.2,.8,.2,1) both .2s` */}
          {/* ScalePressable 内部自带 transform（按压缩放），故定位与入场动画放外层 */}
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 10 * q,
                top: 117.3 * q + topInset,
                width: 80 * q,
                height: 11.7 * q,
              },
              enterCta,
            ]}
          >
            <ScalePressable
              onPress={onPrimary}
              scale={0.98}
              duration={120}
              style={[
                st.cta,
                { borderRadius: 3 * q },
              ]}
            >
              <Text style={[st.ctaText, { fontSize: 4.3 * q, letterSpacing: 0.3 * q }]}>
                立即开户
              </Text>
            </ScalePressable>
          </Animated.View>

          {/* `.login` 已有账户？立即登录 —— 原型用 `enter .8s ... both .25s` */}
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 0,
                right: 0,
                top: 131.2 * q + topInset,
              },
              enterLogin,
            ]}
          >
            <Pressable
              onPress={onLogin}
              style={st.login}
              hitSlop={8}
            >
              <Text style={[st.loginText, { fontSize: 4.2 * q, letterSpacing: 0.2 * q }]}>
                {loginLabel}
              </Text>
            </Pressable>
          </Animated.View>

          {/*
            `.advisor` 一键联系客服 —— 原型用 `enter .8s ... both .3s`
            用户需求 2：删掉前面的客服头像图片，文字左对齐到胶囊左内边距
            ⚠️⚠️ 2026-11-19：点击**弹出系统浏览器**打开客服官网
              `https://kf.threekefu.cn/?merchant=xiaobai`（不再跳 App 内聊天页）
          */}
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 10 * q,
                top: 146.8 * q + topInset,
                width: 80 * q,
                height: 8.9 * q,
              },
              enterAdvisor,
            ]}
          >
            <Pressable
              onPress={() => {
                if (onContactService) {
                  onContactService();
                  return;
                }
                setSheetOpen(true);
              }}
              style={[
                st.advisor,
                { borderRadius: 8.9 * q },
              ]}
            >
              {/**
               * ⚠️ **2026-11-15 用户需求** —— 这段文字**居中**。
               *   （原为绝对定位 + 左内边距，文字偏左。）
               */}
              <Text
                style={[
                  st.advisorText,
                  {
                    left: 0,
                    right: 6 * q,
                    textAlign: 'center',
                    fontSize: 3.4 * q,
                    lineHeight: 8.9 * q,
                  },
                ]}
              >
                一键联系客服，为您提供专业咨询
              </Text>
              <Text style={[st.advisorArrow, { right: 3.2 * q, fontSize: 3.8 * q, lineHeight: 8.9 * q }]}>
                ›
              </Text>
            </Pressable>
          </Animated.View>

          {/* 无障碍文案（原型 `.sr-only`） */}
          <Text accessibilityLabel="证监会持牌，中央编号 AUL711" style={st.srOnly}>
            证监会持牌，中央编号 AUL711
          </Text>
        </>
      ) : null}

      {/* ---------------- `.mask` / `.sheet` 专属服务顾问 ---------------- */}
      <AdvisorSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onOnline={() => {
          setSheetOpen(false);
          onPrimary();
        }}
      />
    </View>
  );
}

/**
 * 专属服务顾问底部弹层 —— 对应原型 `.oa-landing .mask` / `.sheet`
 */
function AdvisorSheet({
  visible,
  onClose,
  onOnline,
}: {
  visible: boolean;
  onClose: () => void;
  onOnline: () => void;
}) {
  const { fontScale } = useTheme();
  const maskOpacity = useMaskFade(visible, 220);
  const slide = useSheetSlide(visible, 240);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={st.maskRoot}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: maskOpacity }]}>
          <Pressable style={st.maskFill} onPress={onClose} />
        </Animated.View>

        <Animated.View style={[st.sheet, slide]}>
          <View style={st.sheetHead}>
            <Text style={[st.sheetTitle, { color: '#1f1f1f', fontSize: 17 * fontScale }]}>
              专属服务顾问
            </Text>
            <Pressable onPress={onClose} hitSlop={10} style={st.sheetClose}>
              <Text style={{ color: '#888', fontSize: 18 * fontScale }}>✕</Text>
            </Pressable>
          </View>
          <Text style={[st.sheetDesc, { color: '#666', fontSize: 14 * fontScale }]}>
            工作日 9:00-21:00 在线，开户、入金、港美股交易问题一对一解答。
          </Text>
          <View style={st.sheetActions}>
            <Pressable onPress={onClose} style={[st.sheetBtn, { backgroundColor: '#fdf5f1' }]}>
              <Text style={[st.sheetBtnText, { color: '#333', fontSize: 15 * fontScale }]}>在线咨询</Text>
            </Pressable>
            <Pressable onPress={onOnline} style={[st.sheetBtn, { backgroundColor: '#ff6600' }]}>
              <Text style={[st.sheetBtnText, { color: '#fff', fontSize: 15 * fontScale }]}>预约回电</Text>
            </Pressable>
          </View>
        </Animated.View>

        {/* ⭐ 2026-11-15：Toast 渲染在 Modal 内部、且是**最后一个子节点** ——
            1) Android Dialog / iOS presented VC 是独立窗口 ⇒ Modal 外的 Toast 会被遮住；
            2) RN 里后渲染的兄弟节点在上层 ⇒ 放最后才能盖住遮罩和弹层。 */}
        <ToastHost modal />
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  root: {
    position: 'relative',
    width: '100%',
    backgroundColor: '#ffffff',
    overflow: 'hidden',
  },
  /**
   * ⚠️ 用户需求 2：开户页要**占满**屏幕（一直撑到底部标签栏），
   *    下方不留空白 ⇒ 高度交给父级 flex 撑满。
   */
  rootFill: { flex: 1 },
  bg: { position: 'absolute', left: 0, top: 0 },

  /* `.coin`
   * ⚠️ 定位（`left` / `top`）已移到外层 `Animated.View`（负责 drift 动画），
   *    这里只保留视觉样式。 */
  coin: {
    backgroundColor: '#FF9A3D',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  coinText: {
    color: 'rgba(255,232,206,0.85)',
    fontWeight: '800',
  },

  /* `.title`
   * ⚠️ 定位（`top`）已移到外层 `Animated.View`（负责入场动画），
   *    这里只保留左右撑满与对齐。 */
  title: {
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 2,
  },
  titleText: {
    color: '#ffffff',
    fontWeight: '700',
    textAlign: 'center',
  },

  /* `.hero` */
  scene: { width: '100%', height: '100%' },
  arrowWrap: { position: 'absolute' },
  arrow: { width: '100%', height: 'auto' },

  /* `.cta`
   * ⚠️ 定位已移到外层 `Animated.View`（负责入场动画），
   *    这里只保留视觉样式 + 铺满外层。 */
  cta: {
    flex: 1,
    zIndex: 2,
    backgroundColor: '#ff6600',
    alignItems: 'center',
    justifyContent: 'center',
    /**
     * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
     *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
     */
    boxShadow: '0px 3px 6px rgba(255,102,0,0.22)',
  },
  ctaText: { color: '#ffffff', fontWeight: '500' },

  /* `.login` —— 定位已移到外层，这里只保留对齐方式 */
  login: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  loginText: { color: '#2f6fde' },

  /* `.advisor` —— 定位已移到外层 `Animated.View`（负责入场动画） */
  advisor: {
    flex: 1,
    zIndex: 2,
    backgroundColor: '#fdf4ef',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  /** ⚠️ 2026-11-15：文字居中（left/right 由 JSX 注入） */
  advisorText: { position: 'absolute', color: '#333333', textAlign: 'center' },
  advisorArrow: { position: 'absolute', color: '#555555' },

  /* `.sr-only` */
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },

  /* `.mask` / `.sheet` */
  maskRoot: { flex: 1, justifyContent: 'flex-end' },
  maskFill: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    width: '100%',
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontWeight: '600' },
  sheetClose: { padding: 4 },
  sheetDesc: { marginTop: 10, marginBottom: 18, lineHeight: 22 },
  sheetActions: { flexDirection: 'row', gap: 12 },
  sheetBtn: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBtnText: { fontWeight: '500' },
});
