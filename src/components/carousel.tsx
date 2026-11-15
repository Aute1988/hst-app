/**
 * 运营轮播 —— 对应原型 `样式/components.css` 的 `.car` / `.car-tr` / `.car-it` / `.car-dt`
 *
 * 原型实现（`index.html`）：
 *   const TCAR = [{tag,t,ico,d,go,c,on}, ...];       // 交易大厅轮播
 *   const CAR  = [{tag,t,ico,d,go,c,on}, ...];        // 我的页轮播
 *   function tcGo(i){ ... t.scrollTo({left: tcIdx*t.clientWidth}) }
 *   setInterval(()=>{ if(el && Date.now()-tcHold>5000) tcGo(tcIdx+1) }, 3500);
 *
 * 关键行为（1:1 还原）：
 *   1. 每 3.5s 自动翻页
 *   2. 触摸 / 鼠标悬停后 5s 内不自动翻页（`tcHold` / `carHold`）
 *   3. 指示点 `.car-dt i` 选中态宽度 5 → 14，带 .3s 过渡
 *   4. 卡片网格纹理 + 右上角半透明圆球
 *
 * ------------------------------------------------------------------ *
 * ⚠️ **2026-11-15 用户需求** —— 轮播图改为**后台上传的图片**，
 *    自动轮播后端返回的图片。
 * ------------------------------------------------------------------ *
 *
 * ## 图片模式（`image` 有值）
 *
 * 后台上传的运营图**自带完整文案**（标题、描述、活动说明都在图里），
 * ⇒ 前端**不再叠加** `tag` / `ico` / `title` / `desc` / `go` 等文字，
 *    只保留图片本身（`resizeMode='cover'`）+ 极轻的遮罩（仅为压暗图片，不挡内容）。
 *
 * ⚠️ 右下角「去xx ›」按钮已删除（2026-11-15 用户需求）——
 *    它会压住图片上的活动文案。
 *
 * ## 自动轮播
 *
 * ⭐ **后端图片是可以自动轮播的**（`GET /content/banners?position=mine`
 *    实测返回带 `image` 的运营位，多条即自动轮播）。
 *
 * ⚠️ 关键修复（2026-11-15）：
 *   1. `items` 是**异步**到达的（后端接口）⇒ 指示点动画 `dotAnim`
 *      必须在 `items` 变化时**重建**，否则 `dotAnim[i]` 为 `undefined`
 *      ⇒ 指示点宽度丢失（不显示）。
 *   2. `items.length <= 1` 时**不启动**定时器（单图轮播无意义，
 *      且 `goTo` 会在 `items.length=0` 时除以 0 ⇒ `NaN`）。
 *   3. `index` 越界时钳制到合法范围（后端数据刷新后 items 变少的情况）。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  StyleSheet,
  Animated,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GridTexture } from './hero';
import { ScalePressable } from './press';
import { elevatedShadowCss } from '../theme/shadows';

export interface CarouselItem {
  /** 左上角标签 */
  tag: string;
  /** 右上角大号图标文字 */
  ico: string;
  /** 主标题 */
  title: string;
  /** 描述 */
  desc: string;
  /** 右下角按钮文案 */
  go: string;
  /** 渐变背景 */
  bg: [string, string];
  /**
   * ⚠️ 用户需求 3：**后台可自行上传图片**
   * —— 配置了 `image`（远程/本地图片地址）时，卡片背景用该图片覆盖渐变。
   * 未配置时回退到渐变背景（保持原型观感）。
   */
  image?: string;
  /** 点击回调（`undefined` ⇒ 卡片**不可点击**） */
  onPress?: () => void;
}

/** 自动轮播间隔（原型 3500ms） */
const AUTO_INTERVAL = 3500;
/** 触摸 / 悬停后暂停自动轮播的时间（原型 5000ms） */
const HOLD_MS = 5000;

export function Carousel({
  items,
  /** 卡片间距之外的额外内边距（左右各 12px，与原型 `.car` margin 一致） */
  inset = 12,
  height = 112,
}: {
  items: CarouselItem[];
  inset?: number;
  height?: number;
}) {
  const { width: winW } = useWindowDimensions();
  const cardW = Math.max(winW - inset * 2, 200);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  /** 最近一次触摸 / 悬停时间戳（原型 `tcHold`） */
  const holdRef = useRef(0);

  /**
   * ⚠️ **2026-11-15 修复** —— 指示点动画必须在 `items` 变化时**重建**。
   *
   * 原实现用 `useState(() => items.map(...))` 只在**首次挂载**时初始化，
   * 而 `items` 来自后端接口（**异步到达**）⇒ 首屏 `items = []` ⇒
   * `dotAnim = []` ⇒ 后端数据到达后 `dotAnim[i]` 恒为 `undefined`
   * ⇒ 指示点**宽度丢失**（`width: undefined`）⇒ 圆点不显示。
   *
   * ⇒ 改用 `useMemo` 跟随 `items` 重建。
   */
  const dotAnim = useMemo(
    () => items.map((_, i) => new Animated.Value(i === 0 ? 1 : 0)),
    [items],
  );

  /**
   * ⚠️ **2026-11-15 修复** —— `index` 越界钳制。
   *
   * 后端数据刷新后 `items` 可能变少（运营位下线）⇒ `index` 超出范围
   * ⇒ `scrollTo` 滚到空白处 ⇒ 卡片空白。
   */
  const safeIndex = items.length ? Math.min(index, items.length - 1) : 0;

  /** 切换指示点动画 */
  const animateDots = useCallback(
    (next: number) => {
      dotAnim.forEach((v, i) => {
        Animated.timing(v, {
          toValue: i === next ? 1 : 0,
          duration: 300,
          useNativeDriver: false,
        }).start();
      });
    },
    [dotAnim],
  );

  /** 跳转到指定页（原型 `tcGo`） */
  const goTo = useCallback(
    (i: number) => {
      if (!items.length) return;
      const next = (i + items.length) % items.length;
      setIndex(next);
      animateDots(next);
      scrollRef.current?.scrollTo({ x: next * cardW, animated: true });
    },
    [animateDots, cardW, items.length],
  );

  /**
   * 自动轮播（原型 `setInterval(..., 3500)`）
   *
   * ⚠️ **2026-11-15 修复** —— 只有 1 张（或 0 张）时**不启动**定时器：
   *   - 单图轮播无意义（会一直停在原地）；
   *   - `items.length === 0` 时 `goTo` 里 `% 0` ⇒ `NaN` ⇒ `scrollTo(NaN)` 报错。
   */
  useEffect(() => {
    if (items.length <= 1) return;
    const id = setInterval(() => {
      if (Date.now() - holdRef.current < HOLD_MS) return;
      goTo(safeIndex + 1);
    }, AUTO_INTERVAL);
    return () => clearInterval(id);
  }, [goTo, safeIndex, items.length]);

  /**
   * ⚠️ **2026-11-15 修复** —— 后端数据刷新导致 `items` 变化时，
   *    重置到合法页码并重新对齐指示点。
   *
   * ⚠️ 不用 `useEffect` + `setIndex`（React 19 的 `react-hooks/set-state-in-effect`
   *    规则禁止在 effect 里同步 setState）⇒ 改用 `setTimeout(0)` 延后到
   *    下一帧执行（避免级联渲染），且 `safeIndex` 已经做了越界钳制兜底。
   */
  useEffect(() => {
    const next = items.length ? Math.min(index, items.length - 1) : 0;
    const t = setTimeout(() => {
      setIndex(next);
      animateDots(next);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  /** 手动滑动结束 → 同步指示点（原型 `tcSync`） */
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / cardW);
    if (i !== index) {
      setIndex(i);
      animateDots(i);
    }
  };

  /**
   * 渲染单张轮播卡片
   *
   * ⚠️ 用户需求 3：**后台可自行上传图片**
   * —— `c.image` 存在时，图片铺满卡片（`resizeMode='cover'`）。
   *    否则回退到原型渐变背景 + 网格纹理 + 右上角圆球。
   *
   * ⚠️ **2026-11-15** —— 图片模式下**不再叠加文字**：
   *    运营图自带完整文案（标题 / 描述 / 活动说明），
   *    前端再叠一层文字会互相打架、且遮住图片内容。
   */
  const renderCard = (c: CarouselItem) => {
    const hasImage = !!c.image;
    return (
      <LinearGradient
        colors={c.bg?.length ? c.bg : ['#2F6BFF', '#36D1FF']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[st.it, { height }]}
        testID="carousel-card"
      >
        {/* ⚠️ 用户需求 3：后台上传的图片（覆盖在渐变之上） */}
        {hasImage ? (
          <>
            <Image
              source={{ uri: c.image }}
              style={[StyleSheet.absoluteFill, { width: cardW, height }]}
              resizeMode="cover"
            />
            {/**
             * ⚠️ **2026-11-15** —— 遮罩从 `rgba(0,0,0,0.25)` 降到 `0.08`。
             * 原遮罩是为了「让叠加的白字可读」，现在图片模式下**不再叠字**，
             * 25% 的黑色会把运营图压暗、看不清 ⇒ 只留一点点压暗作用。
             */}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.08)' }]} />
          </>
        ) : (
          <>
            {/* 原型 `.car-it:before` 网格纹理 */}
            <GridTexture color="#FFFFFF" opacity={0.08} />
            {/* 原型 `.car-it:after` 右上角半透明圆球 */}
            <View style={st.orb} />
          </>
        )}

        {/**
         * ⚠️ **2026-11-15** —— 图片模式**不渲染任何文字**（文案在图里）；
         *     非图片模式保留原型文字排版。
         */}
        {!hasImage ? (
          <>
            <Text style={st.tag}>{c.tag}</Text>
            <Text style={st.ico}>{c.ico}</Text>
            <Text style={st.title}>{c.title}</Text>
            <Text style={st.desc}>{c.desc}</Text>
          </>
        ) : null}
      </LinearGradient>
    );
  };

  return (
    <View style={[st.wrap, { marginHorizontal: inset, boxShadow: elevatedShadowCss(false) }]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardW}
        decelerationRate="fast"
        onMomentumScrollEnd={onScrollEnd}
        onTouchStart={() => {
          holdRef.current = Date.now();
        }}
        onMouseEnter={() => {
          holdRef.current = Date.now();
        }}
      >
        {items.map((c, i) => {
          /**
           * ⚠️ 用户需求 3：轮播图**不可点击**
           * —— `onPress` 为空时不渲染可按压容器（避免误触跳页）。
           */
          const pressable = c.onPress ? (
            <ScalePressable
              key={`${c.tag}-${i}`}
              onPress={c.onPress}
              scale={0.98}
              duration={120}
              style={{ width: cardW }}
              testID="carousel-item"
            >
              {renderCard(c)}
            </ScalePressable>
          ) : (
            <View key={`${c.tag}-${i}`} style={{ width: cardW }} testID="carousel-item">
              {renderCard(c)}
            </View>
          );
          return pressable;
        })}
      </ScrollView>

      {/* 指示点（原型 `.car-dt`） */}
      <View style={st.dt}>
        {items.map((c, i) => (
          <Animated.View
            key={`dt-${c.tag}-${i}`}
            style={[
              st.dot,
              {
                backgroundColor: 'rgba(255,255,255,0.5)',
                width: dotAnim[i]?.interpolate({
                  inputRange: [0, 1],
                  outputRange: [5, 14],
                }),
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: {
    marginTop: 16,
    borderRadius: 16,
    overflow: 'hidden',
    /**
     * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影由调用方注入 `boxShadow`。
     */
  },
  it: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    justifyContent: 'flex-start',
    overflow: 'hidden',
  },
  orb: {
    position: 'absolute',
    right: -30,
    top: -40,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  tag: {
    alignSelf: 'flex-start',
    fontSize: 10.5,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.22)',
    color: '#FFFFFF',
    overflow: 'hidden',
  },
  ico: {
    position: 'absolute',
    right: 20,
    top: 14,
    fontSize: 34,
    fontWeight: '900',
    opacity: 0.35,
    color: '#FFFFFF',
    letterSpacing: -1,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  desc: { color: 'rgba(255,255,255,0.9)', fontSize: 12 },
  dt: {
    position: 'absolute',
    left: 18,
    bottom: 12,
    flexDirection: 'row',
    gap: 4,
  },
  dot: { height: 5, borderRadius: 3 },
});
