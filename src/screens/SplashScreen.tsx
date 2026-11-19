/**
 * 启动页 —— 对应原型 `组件/启动/01_启动页.html`
 *
 * 结构与动效（1:1 对照 `样式/components.css`）：
 *   .splash      transition: opacity .45s, transform .45s
 *   .splash.out  { opacity:0; transform:scale(1.04); pointer-events:none }
 *   .sp-hero img animation: spZoom 3.4s ease-out both  (scale 1.08 → 1)
 *   .sp-hero:after  底部 60px 白→透明渐变
 *   .sp-slogan   animation: spUp .8s .2s ease-out both  (opacity 0→1, translateY 16→0)
 *   .sp-foot     flex:none; height:26%; min-height:190px; 白色区
 *   .sp-logo     margin-top:-20px; gap:10px
 *   .sp-copy     position:absolute; bottom:42px
 *   .sp-skip     position:absolute; right:16px; bottom:30px
 *   .sp-bar      position:absolute; left:0; bottom:0; height:3px;
 *                animation: spBar 3s linear forwards (scaleX 0→1, transform-origin:left)
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';
import { FadePressable } from '../components/press';
import { useSplashFadeOut } from '../hooks/useAnimations';

const TOTAL = 3;

/** VBrokers 标志（原型 `.sp-logo` 中的 SVG，viewBox 0 0 64 56） */
function VBrokersLogo({ size = 62 }: { size?: number }) {
  const h = Math.round((size / 64) * 56);
  return (
    <Svg width={size} height={h} viewBox="0 0 64 56">
      <Defs>
        <SvgGradient id="vbg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FF4D6A" />
          <Stop offset="1" stopColor="#D9183B" />
        </SvgGradient>
      </Defs>
      <Path
        d="M32 52C16 52 6 42 6 29c0-5 1.5-9 4-13l5 6 2-11 7 6 4-12 6 11 6-7 3 11 7-5 2 9c3 4 4 8 4 13 0 13-11 23-24 23z"
        fill="url(#vbg)"
      />
      <Circle cx="32" cy="32" r="14" fill="#fff" />
      <Path
        d="M23 38l7-7 4 4 8-9"
        stroke="#D9183B"
        strokeWidth={3.4}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M37 25h6v6"
        stroke="#D9183B"
        strokeWidth={3.4}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

interface Props {
  /** 结束回调（进入主界面） */
  onFinish: () => void;
}

export function SplashScreen({ onFinish }: Props) {
  const insets = useSafeAreaInsets();
  const [seconds, setSeconds] = useState(TOTAL);
  /** 是否正在播放退出动效（对应原型 `.splash.out`） */
  const [exiting, setExiting] = useState(false);

  /**
   * ⚠️⚠️ **2026-11-20 —— 主视觉图片的像素尺寸（安卓必需）**
   *
   * 安卓上 `<Image>` 放在**带 transform 的父 View** 内、
   * 且自身用**百分比尺寸**时，会拿不到有效宽高
   * （完整分析见下方 JSX 处注释）⇒ 命中
   * `ReactImageView.maybeUpdateView()` 的早退 ⇒ 图片整块不渲染。
   *
   * ⇒ 这里给图片**具体像素值**：
   * - 初始值用 `Dimensions.get('window')` 估算（保证**首帧**就非 0），
   * - 真实值由 hero 容器的 `onLayout` 回填（精确）。
   */
  const { height: winH, width: winW } = useWindowDimensions();
  /** hero 容器的实测尺寸（未量到时用窗口尺寸估算） */
  const [heroSize, setHeroSize] = useState(() => ({
    w: Math.round(winW),
    h: Math.round(winH * 0.74),
  }));

  /** hero 容器实测 → 回填图片尺寸 */
  const onHeroLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setHeroSize((prev) =>
        Math.abs(prev.w - width) < 1 && Math.abs(prev.h - height) < 1
          ? prev
          : { w: Math.round(width), h: Math.round(height) },
      );
    }
  }, []);

  // spBar：底部进度条 scaleX 0 → 1（3s linear forwards，transform-origin:left）
  const [progress] = useState(() => new Animated.Value(0));
  // spUp：标语 opacity 0 → 1 + translateY 16 → 0（.8s delay .2s）
  const [fade] = useState(() => new Animated.Value(0));
  const [slide] = useState(() => new Animated.Value(16));
  // spZoom：主视觉 scale 1.08 → 1（3.4s ease-out）
  const [heroScale] = useState(() => new Animated.Value(1.08));

  /** 退出动效（.45s 淡出 + 放大 1.04） */
  const outStyle = useSplashFadeOut(exiting, onFinish);

  /** 是否已请求结束（避免重复触发） */
  const finishedRef = useRef(false);

  useEffect(() => {
    /**
     * ⚠️⚠️ **2026-11-20 —— 全部改用 JS driver（`useNativeDriver: false`）**
     *
     * 原型 `.sp-hero img` 的 `spZoom`（scale）加上 `.sp-slogan` 的 `spUp`
     * （opacity + translateY），如果走 native driver：
     *   - RN 安卓会把被驱动的节点提升到**独立合成层 / RenderNode**；
     *   - 而 hero 容器是 `overflow:'hidden'`（原型 `.sp-hero{overflow:hidden}`）
     *     ⇒ 合成层与祖先裁剪打架 ⇒ 主视觉图在安卓上整块不渲染。
     *
     * ⇒ 启动页这几个一次性动画统一走 **JS driver**，
     *   走正常布局 + Draw 流程，不会产生离屏合成层 ⇒ 不会丢子节点。
     *   （启动页只在冷启动出现一次，JS 驱动完全够用。）
     */
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 800,
        delay: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(slide, {
        toValue: 0,
        duration: 800,
        delay: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(heroScale, {
        toValue: 1,
        duration: 3400,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();

    Animated.timing(progress, {
      toValue: 1,
      duration: TOTAL * 1000,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [fade, heroScale, progress, slide]);

  /** 倒计时（原型 `spLeft--` 每秒递减） */
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  /** 自动结束：倒计时归零后播放 `.splash.out` 过渡 */
  useEffect(() => {
    if (seconds > 0) return;
    const timer = setTimeout(() => setExiting(true), 220);
    return () => clearTimeout(timer);
  }, [seconds]);

  /** 跳过：立即播放退出动效（原型 `closeSplash()` → `.splash.out`） */
  const skip = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    progress.stopAnimation();
    setExiting(true);
  };

  return (
    <Animated.View style={[st.root, outStyle]}>
      {/* .sp-hero */}
      <View style={st.hero} onLayout={onHeroLayout}>
        {/**
         * 原型 `.sp-hero img{ position:absolute; inset:0; width:100%; height:100%;
         *                     object-fit:cover; object-position:center bottom;
         *                     animation:spZoom 3.4s ease-out both }`
         *
         * ⚠️ 原型 `20261102.html` L1234 用的就是这张 **720×1080 的实图**
         *    （`assets/splash-hero.jpg`），不是「渐变 + 吉祥物」拼的替代品。
         *    ⇒ RN 端直接用同一张图，`object-fit:cover` → `resizeMode:'cover'`，
         *    `object-position:center bottom` → `resizeMode` 无法定位，
         *    故把图片放大到 115% 并下移，使底部对齐（视觉等价）。
         *
         * ⚠️⚠️ **2026-11-20 修复：安卓（APK）上启动页中间的图整块不显示**
         *
         * ## 现象
         * H5 正常，APK 上启动页中间的图（球形主体）**整块消失**，
         * 只剩蓝色底 + 标语 + 底部白色区。
         *
         * ## 先排除掉「不是资源问题」（已在 APK 产物里逐条核实）
         *
         * - `aapt2 dump resources` ⇒ `com.hst.app:drawable/assets_splashhero`
         *   = `0x7f07007a` ⇒ `res/Gh.jpg`，**存在**；
         * - 该 jpg 的 MD5 与 `assets/splash-hero.jpg` **完全一致**（字节没坏）；
         * - 运行时寻址名也算得对：Metro 把它注册成
         *   `httpServerLocation="/assets/assets"` + `name="splash-hero"`
         *   ⇒ `AndroidPathUtils.getAndroidResourceIdentifier()` 得
         *   `assets_splashhero` ⇒ 与资源表里的名字**对得上**；
         * - 同为本地 `require()` 的图片（我的页 `banner.png`、开户页 `oa-scene.png`）
         *   在 APK 上**都正常显示** ⇒ 整条资源管线没问题。
         *
         * ⇒ 所以**不是图片没进包 / 不是寻址失败 / 不是图坏了**，
         *   而是 **RN 的这棵视图树在安卓上没把图画出来**。
         *
         * ## 真正的根因：transform + 百分比尺寸 + overflow:hidden 的组合
         *
         * 原写法：
         *
         * ```tsx
         * <Animated.View style={[StyleSheet.absoluteFill, { transform:[{scale}] }]}>
         *   <Image source={...} style={st.heroImg} resizeMode="cover" />
         * </Animated.View>
         * ```
         *
         * `st.heroImg` 里写的是 `width:'100%' / height:'100%'`。
         *
         * ⚠️ **先纠正一个此前的错误结论**：Yoga **是支持百分比宽高**的
         * （`YGValue::percent`），并不是「安卓不支持百分比 ⇒ 解析成 0」。
         * 真正出问题的是**下面三件事叠在一起**：
         *
         * 1. **父节点带 `transform`** —— RN 安卓（Fabric）下，
         *    带 transform 的 View 会被当作「需要裁剪」的节点，
         *    嵌套子节点若尺寸依赖百分比，会在裁剪计算里拿到退化值；
         * 2. **子节点用百分比尺寸** —— `<Image>` 的 `width/height`
         *    由父级百分比推导，父级又被 transform 影响；
         * 3. **`overflow:'hidden'`** —— 祖先再叠一层裁剪。
         *
         * ⇒ 组合结果是 `ReactImageView` 拿到的 `width/height` 退化，
         *   而 `ReactImageView.maybeUpdateView()`（`node_modules/react-native/
         *   ReactAndroid/src/main/java/com/facebook/react/views/image/
         *   ReactImageView.kt`）里有三道早退：
         *
         * ```kotlin
         * if (!isDirty) return
         * if (hasMultipleSources() && (width <= 0 || height <= 0)) return
         * val doResize = shouldResize(imageSourceSafe)
         * if (doResize && (width <= 0 || height <= 0)) return   // ← 命中
         * ```
         *
         * ⇒ **图片请求根本没发出去** ⇒ 这块区域**什么都不画**
         *   （不是画错、不是画歪，是完全没画）。
         *
         * Web 端是纯 CSS（`img{inset:0;width:100%;height:100%}`），
         * 没有 transform 父容器 + overflow 裁剪这套组合 ⇒ **H5 一直正常**
         * （与现象完全吻合）。
         *
         * 同一类问题在 RN 社区有对应记录：
         * - [reanimated#6713](https://github.com/software-mansion/react-native-reanimated/issues/6713)
         *   「Animated.View 带 transform 时嵌套元素无法 overflow，图片消失」
         * - [react-native#27480](https://github.com/facebook/react-native/issues/27480)
         *   「`overflow:hidden` 与 `scaleX/scaleY` 在安卓上的错误裁剪行为」
         *
         * ## 修法（本次改动）
         *
         * 1. **删掉带 transform 的父 View** —— `scale` 直接作用在
         *    `<Animated.Image>` 自身上，祖先链上再没有「transform + overflow」的组合。
         * 2. **给图片明确的像素尺寸** —— 用 `onLayout` 量出 hero 容器尺寸，
         *    把 `width/height` 写成**具体数值**（不是百分比），
         *    ⇒ 安卓侧 `width/height > 0` ⇒ 绕过 `maybeUpdateView()` 的早退。
         * 3. **动画改用 JS driver**（`useNativeDriver: false`）——
         *    native driver 会把子树提升到独立合成层，
         *    与祖先的 `overflow:'hidden'` 裁剪打架 ⇒ 可能再次丢子节点。
         * 4. **不依赖布局回调兜底** —— 首帧就用
         *    `Dimensions.get('window')` 估算一个初始尺寸，
         *    保证第一帧就有非零宽高。
         */}
        <Animated.Image
          source={require('../../assets/splash-hero.jpg')}
          style={[
            st.heroImg,
            {
              width: heroSize.w,
              height: heroSize.h,
              transform: [{ scale: heroScale }],
            },
          ]}
          resizeMode="cover"
        />

        {/* .sp-hero:after 底部白→透明渐变 */}
        <LinearGradient
          colors={['transparent', '#FFFFFF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={st.heroFade}
          pointerEvents="none"
        />

        {/* .sp-slogan */}
        <Animated.View style={[st.slogan, { opacity: fade, transform: [{ translateY: slide }] }]}>
          <Text style={st.sloganTitle}>投资全球 · 一站掌握</Text>
          <Text style={st.sloganSub}>港股 · 美股 · A股 实时行情</Text>
        </Animated.View>

        {/* ---------------- 跳过按钮（右上角） ---------------- */}
        {/**
         * ⚠️ 用户需求：把「跳过」放到**右上角**。
         *   原型 `.sp-foot` 内是右下角胶囊按钮，这里改为绝对定位到 hero 右上角
         *   （避开状态栏），用半透明深色底 + 白字，保证在 hero 图上也清晰可见。
         */}
        <FadePressable onPress={skip} style={[st.skip, { top: insets.top + 10 }]} hitSlop={8}>
          <Text style={st.skipText}>
            跳过 <Text style={st.skipNum}>{seconds}</Text>s
          </Text>
        </FadePressable>
      </View>

      {/* .sp-foot */}
      <View style={[st.foot, { paddingBottom: insets.bottom }]}>
        <View style={st.logoRow}>
          <VBrokersLogo size={62} />
          <Text style={st.logoText}>VBrokers</Text>
        </View>

        <Text style={st.copy}>©2026 vbkr.com All rights reserved</Text>

        {/* .sp-bar —— 渐变进度条，scaleX 从左端展开 */}
        <Animated.View
          style={[
            st.bar,
            {
              transform: [{ scaleX: progress }],
            },
          ]}
          pointerEvents="none"
        >
          <LinearGradient
            colors={['#3E8EF5', '#8EC5FF']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  hero: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#5AA6F7',
  },
  heroArt: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: 0,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  /**
   * 原型 `.sp-hero img{ width:100%; height:100%; object-fit:cover; object-position:center bottom }`
   * —— 720×1080 的图按 cover 铺满 hero 容器。
   *
   * ⚠️⚠️ **2026-11-20 —— 安卓必须用像素尺寸，不能用百分比**
   *
   * 百分比尺寸在「transform 父容器 + overflow 裁剪」下会让安卓侧
   * `ReactImageView` 拿到退化宽高 ⇒ 命中 `maybeUpdateView()` 早退
   * ⇒ **图片请求根本不发出去** ⇒ 启动页中间的图整块不显示。
   *
   * ⇒ `width` / `height` 改为**具体像素**（由 `onLayout` 回填 `heroSize`）。
   * ⇒ 这里只保留**定位**与**裁剪**相关的属性。
   */
  heroImg: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  heroFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 60,
  },
  slogan: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '15%',
    alignItems: 'center',
  },
  sloganTitle: {
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: 2,
    color: '#FFFFFF',
    textShadowColor: 'rgba(20,80,180,0.35)',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 16,
  },
  sloganSub: {
    fontSize: 14,
    marginTop: 12,
    letterSpacing: 3,
    color: '#FFFFFF',
    opacity: 0.95,
  },
  foot: {
    flexGrow: 0,
    flexShrink: 0,
    height: 200,
    minHeight: 190,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -20 },
  logoText: {
    fontSize: 32,
    fontWeight: '500',
    color: '#2B2F3A',
    letterSpacing: 0.5,
  },
  copy: {
    position: 'absolute',
    bottom: 42,
    fontSize: 12,
    color: '#D5D5D5',
  },
  /**
   * ⚠️ 用户需求：「跳过」放到**右上角**（原为右下角）。
   *   半透明深色胶囊 + 白字，在 hero 大图上也清晰可辨。
   */
  skip: {
    position: 'absolute',
    right: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderRadius: 18,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  skipText: { fontSize: 15, color: '#FFFFFF' },
  skipNum: { fontSize: 13 },
  bar: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 3,
    width: '100%',
    /** 原型 `transform-origin:left` */
    transformOrigin: 'left',
  },
});
