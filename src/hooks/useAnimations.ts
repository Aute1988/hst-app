/**
 * 动效基础设施 —— 对应原型 `样式/components.css` 中所有 transition / @keyframes
 *
 * 原型动效清单（全部在此集中实现，页面按需取用）：
 *
 * | 原型 | 说明 | 导出 |
 * |---|---|---|
 * | `.splash` transition opacity .45s, transform .45s | 启动页淡出 | `useFadeOut` |
 * | `spZoom` 3.4s | 启动页主图缩放 | `useSplashZoom` |
 * | `spUp` .8s .2s | 启动页标语上浮 | `useSplashSlogan` |
 * | `spBar` 3s linear | 启动页进度条 | `useSplashBar` |
 * | `.flash` fl .6s | 行情闪烁 | `useFlash` |
 * | `lvp` 1.2s infinite | 7x24 直播呼吸点 | `usePulse` |
 * | `lvin` 1.6s | 7x24 新条目滑入 | `useSlideInTop` |
 * | `scan` 6s linear infinite | 头部扫描光带 | `useScanLight` |
 * | `tk` 36s linear infinite | 行情跑马灯 | `useMarquee` |
 * | `blink` 2s infinite | 标题小圆点 | `useBlink` |
 * | `.bar i` transition height .6s | 柱状图高度动画 | `useBarHeight` |
 * | `.tg` transition .2s | 开关滑块 | `useToggleKnob` |
 * | `.chip:active` scale(.96) | 选项按钮按压 | `usePressScale` |
 * | `.gi:active` scale(.94) | 宫格按压 | `usePressScale` |
 * | `.icard:active` translateY(1px) scale(.98) | 指数卡按压 | `usePressScale` |
 * | `.srow:active` translateY(1px) scale(.98) | 列表行按压 | `usePressScale` |
 * | `.ts-step i:active` scale(.92) | 步进按钮按压 | `usePressScale` |
 * | `.ts-ob div:active` opacity .6 | 盘口按压 | `usePressScale` |
 * | `.hh-arr` / `.hm-ar` / `.fe-ar` rotate 90deg .2s | 箭头旋转展开 | `useChevron` |
 * | `.hh-drop` grid-template-rows .25s | 持仓市场下拉 | `useCollapse` |
 * | `.fe-dt` | 折叠详情展开 | `useCollapse` |
 * | `.faq .q2.open` | FAQ 手风琴 | `useCollapse` |
 * | `.podcast.playing` podp 90s | 播客进度 | `usePodcastProgress` |
 * | `.car-dt i` transition .3s | 轮播指示点 | 状态驱动即可 |
 * | `.tab.on:before` | 底部导航发光条 | 状态驱动即可 |
 * | `.dmask` / `.sheet` transform .28s | 弹层滑入 | `useSheetSlide` |
 *
 * 说明：所有 `Animated.Value` 均通过 `useState(() => new Animated.Value())` 创建，
 * 避免 React Compiler 的 `react-hooks/refs` 规则在渲染期读取 ref。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, type ViewStyle, useWindowDimensions } from 'react-native';

/** 创建稳定的 Animated.Value（懒初始化，只创建一次） */
function useAnimValue(initial: number): Animated.Value {
  const [v] = useState(() => new Animated.Value(initial));
  return v;
}

/* ------------------------------------------------------------------ *
 * 通用：按压缩放（原型中大量 `:active { transform: scale(.xx) }`)
 * ------------------------------------------------------------------ */

/**
 * 按压缩放动效。
 * @param scale 按下时的缩放（默认 0.96）
 * @param duration 过渡时长（默认 100ms，对应 CSS `transform .1s`）
 * @param translateY 按下时的 Y 位移（px），对应 CSS `translateY(1px)`
 */
export function usePressScale(scale = 0.96, duration = 100, translateY = 0) {
  const value = useAnimValue(0);

  const onPressIn = useCallback(() => {
    Animated.timing(value, {
      toValue: 1,
      duration,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [duration, value]);

  const onPressOut = useCallback(() => {
    Animated.timing(value, {
      toValue: 0,
      duration,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [duration, value]);

  const style = useMemo(
    () => ({
      transform: [
        { scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) },
        ...(translateY
          ? [
              {
                translateY: value.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, translateY],
                }),
              },
            ]
          : []),
      ],
    }),
    [scale, translateY, value],
  );

  return { style, onPressIn, onPressOut };
}

/* ------------------------------------------------------------------ *
 * 启动页（`.splash` / `spZoom` / `spUp` / `spBar`）
 * ------------------------------------------------------------------ */

/**
 * 启动页淡出 + 放大（`.splash.out { opacity:0; transform:scale(1.04) }`，transition .45s）
 *
 * ⚠️⚠️ **2026-11-20 —— 安卓必须用 JS 驱动（`useNativeDriver: false`）**
 *
 * 启动页根节点 `st.root` 下面套着 `st.hero`（`overflow:'hidden'`），
 * 而主视觉图 `splash-hero.jpg` 就在 hero 里。
 *
 * 原型 `.splash.out` 同时动 `opacity` + `transform:scale(1.04)`。
 * 如果这两个属性用 **native driver**：
 *   - `opacity` 走原生合成层 ⇒ RN 会把整棵子树提升到**独立的 Surface / RenderNode**；
 *   - 而 `transform:scale` 又会让这个 Surface 重新参与布局裁剪；
 *   - ⇒ 安卓（Fabric）上二者叠加时，hero 里的 `<Image>` 子节点
 *     **被裁剪/丢层 ⇒ 整块不渲染**（用户反馈「启动页中间的组件没出来」）。
 *
 * 这是 RN 已知问题（见 reanimated#6713 / facebook/react-native#27480）：
 * 「带 transform 的 Animated.View 会表现得像 overflow:hidden，嵌套的图片会消失」。
 *
 * ⇒ 这里统一用 **JS driver**（`useNativeDriver: false`），
 *    属性走正常的 Yoga 布局 + Draw 流程 ⇒ 不会创建离屏合成层 ⇒ 不会丢子节点。
 *    代价只是启动页这 0.45s 的一次性动画不跑在 UI 线程上（完全可接受）。
 */
export function useSplashFadeOut(exiting: boolean, onDone?: () => void) {
  const opacity = useAnimValue(1);
  const scale = useAnimValue(1);

  useEffect(() => {
    if (!exiting) return;
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 450,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
      Animated.timing(scale, {
        toValue: 1.04,
        duration: 450,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
    ]);
    anim.start(({ finished }) => {
      if (finished) onDone?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exiting, opacity, scale]);

  return useMemo(
    () => ({ opacity, transform: [{ scale }] }),
    [opacity, scale],
  );
}

/** 启动页主视觉缓慢缩放（`spZoom` 3.4s ease-out） */
export function useSplashZoom() {
  const scale = useAnimValue(1.08);

  useEffect(() => {
    Animated.timing(scale, {
      toValue: 1,
      duration: 3400,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [scale]);

  return useMemo(() => ({ transform: [{ scale }] }), [scale]);
}

/** 启动页标语上浮（`spUp` .8s .2s ease-out） */
export function useSplashSlogan() {
  const opacity = useAnimValue(0);
  const translateY = useAnimValue(16);

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 800,
      delay: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    Animated.timing(translateY, {
      toValue: 0,
      duration: 800,
      delay: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [opacity, translateY]);

  return useMemo(
    () => ({ opacity, transform: [{ translateY }] }),
    [opacity, translateY],
  );
}

/** 启动页底部进度条（`spBar` 3s linear forwards） */
export function useSplashBar() {
  const scaleX = useAnimValue(0);

  useEffect(() => {
    Animated.timing(scaleX, {
      toValue: 1,
      duration: 3000,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start();
  }, [scaleX]);

  return useMemo(
    () => ({ transform: [{ scaleX }], transformOrigin: 'left' } as ViewStyle),
    [scaleX],
  );
}

/* ------------------------------------------------------------------ *
 * 通用循环动效
 * ------------------------------------------------------------------ */

/**
 * 呼吸光环（`lvp` 1.2s infinite 的等价实现）
 *
 * 原型：
 *   `.lv-on i { width:8px; height:8px; border-radius:50%; background:var(--up);
 *               animation: lvp 1.2s infinite }`
 *   `@keyframes lvp { 0%{box-shadow:0 0 0 0 rgba(244,81,30,.5)}
 *                     100%{box-shadow:0 0 0 8px rgba(244,81,30,0)} }`
 *
 * RN 无法用 native driver 动画 `box-shadow`，
 * 故用一层**同心光环 View**（`scale` 1→2 + `opacity` .5→0）等价表达「光圈扩散」。
 * 该 style 需配合外层容器 `overflow:'visible'` 使用。
 */
export function usePulse(duration = 1200) {
  const value = useAnimValue(0);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [duration, value]);

  return useMemo(
    () => ({
      opacity: value.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
      transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, 2] }) }],
    }),
    [value],
  );
}

/**
 * 小圆点闪烁（`blink` 2s infinite：50% 时 opacity .25）
 */
export function useBlink(duration = 2000) {
  const value = useAnimValue(0);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration: duration / 2, useNativeDriver: true }),
        Animated.timing(value, { toValue: 0, duration: duration / 2, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [duration, value]);

  return useMemo(
    () => ({ opacity: value.interpolate({ inputRange: [0, 1], outputRange: [1, 0.25] }) }),
    [value],
  );
}

/**
 * 跑马灯横向滚动（`tk` 36s linear infinite）。
 *
 * ⚠️ 用户反馈：「市场的顶部这个从右往左的banner会不走了，偶尔的」。
 *
 * 根因有两处，本函数一并修复：
 *
 * 1. **宽度抖动导致动画重启**
 *    跑马灯的循环位移量 = 单份内容宽度（`distance`）。
 *    行情每跳动一次，价格文本宽度会变（`+0.87%` → `+12.36%`），
 *    于是 `distance` 在几十像素内来回变化 ⇒ `useEffect` 依赖变化 ⇒
 *    动画被 stop 并 `setValue(0)` **跳回起点**。
 *    ⇒ 修复：**位移量只在变化超过阈值时才更新**（小抖动直接忽略）。
 *
 * 2. **动画被意外中断后不会恢复**
 *    RN Web / 后台标签页下 `Animated.loop` 偶发停摆且不自动恢复。
 *    ⇒ 修复：加一个**看门狗**（定时检查位移值是否还在变化，
 *      若长时间不动则重新启动循环）。
 */
export function useMarquee(duration = 36000, distance = 0) {
  const translateX = useAnimValue(0);

  /** 当前正在运行的循环动画 */
  const loopRef = useRef<Animated.CompositeAnimation | null>(null);
  /** 上一次观测到的位移值 */
  const lastValRef = useRef(0);
  /** 上一次位移值变化的时间戳 */
  const lastChangeRef = useRef(0);

  /** 监听位移值变化（用于看门狗判断「是否还在走」） */
  useEffect(() => {
    const id = translateX.addListener(({ value }) => {
      if (value !== lastValRef.current) {
        lastValRef.current = value;
        lastChangeRef.current = Date.now();
      }
    });
    return () => translateX.removeListener(id);
  }, [translateX]);

  useEffect(() => {
    // 距离未测量出来时不要启动动画，否则 translateX 会被置为 -0 或跳变
    if (distance <= 0) return undefined;

    const loop = Animated.loop(
      Animated.timing(translateX, {
        toValue: -distance,
        duration,
        easing: Easing.linear,
        /**
         * ⚠️ Web 端不能走 native driver ——
         *    RN Web 的 native driver 实现会在动画被重入时静默停摆。
         */
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loopRef.current = loop;
    loop.start();
    lastChangeRef.current = Date.now();

    return () => {
      loop.stop();
      loopRef.current = null;
    };
  }, [distance, duration, translateX]);
  /**
   * 看门狗 —— 动画长时间不动就重新启动。
   *
   * 判定阈值：`Math.max(1500, duration / 12)`，
   * 即「在这段时间里位移值一次都没变」⇒ 认为动画已停摆。
   *
   * ⚠️ **重启后不能顺手把 `lastChangeRef` 刷新为「现在」**：
   *   若动画其实**并没有真的跑起来**（例如浏览器刚恢复、
   *   rAF 还没派发，或 `loop.start()` 被 RN Web 静默忽略），
   *   那么刷新时间戳等于**告诉看门狗「一切正常」**，
   *   下一轮检查又会因为「刚刷新过」而跳过 ⇒ 跑马灯**永久停摆**。
   *
   *   实测（挂起 rAF 模拟浏览器挂起）：
   *     挂起 → 位移停在 -249.147 不动
   *     恢复 → 位移**始终**停在 -249.147，动画再也起不来。
   *
   * ⇒ 正确做法：重启后**不更新时间戳**，
   *   让看门狗在下一个周期发现「仍然没动」⇒ 再次重启，直到真的动起来。
   */
  useEffect(() => {
    if (distance <= 0) return undefined;
    const threshold = Math.max(1500, Math.round(duration / 12));
    const timer = setInterval(() => {
      if (Date.now() - lastChangeRef.current < threshold) return;
      const loop = loopRef.current;
      if (!loop) return;
      loop.stop();
      loop.start();
      /**
       * ⚠️ 故意**不**更新 `lastChangeRef` —— 见上方注释。
       * 若动画真的恢复了，位移值一变，listener 会自动刷新时间戳。
       */
    }, 800);
    return () => clearInterval(timer);
  }, [distance, duration]);

  return useMemo(() => ({ transform: [{ translateX }] }), [translateX]);
}

/**
 * 头部扫描光带（`scan` 6s linear infinite：从 left -40% 扫到 120%）
 *
 * 原型 `样式/components.css` L354-355：
 * ```
 * .hd:after{ left:-40%; top:0; bottom:0; width:40%;
 *            background:linear-gradient(90deg,transparent,rgba(255,255,255,.12),transparent);
 *            animation:scan 6s linear infinite }
 * @keyframes scan{ to{ left:120% } }
 * ```
 *
 * ⚠️ `left` 是**相对容器宽度**的百分比；RN 无法直接动画 `left`，
 *    故换算成 `translateX` 的像素位移：
 *    起点 `-40% × 容器宽`，终点 `120% × 容器宽`。
 *
 * @param containerWidth 头部容器宽度（px）。传入后位移按实际宽度精确换算；
 *                       不传则按 390（iPhone 基准）估算。
 */
export function useScanLight(containerWidth?: number) {
  const translateX = useAnimValue(0);
  const width = containerWidth ?? 390;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(translateX, {
        toValue: 1,
        duration: 6000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [translateX]);

  return useMemo(
    () => ({
      transform: [
        {
          translateX: translateX.interpolate({
            inputRange: [0, 1],
            outputRange: [-width * 0.4, width * 1.2],
          }),
        },
      ],
    }),
    [translateX, width],
  );
}

/**
 * 行情闪烁（`fl` .6s：0% opacity .35 → 100% opacity 1）
 * @param trigger 变化时重新播放
 */
export function useFlash(trigger: unknown) {
  const opacity = useAnimValue(1);
  /** 首次渲染不播放闪烁（原型 `.flash` 只在价格变化时触发） */
  const firstRef = useRef(true);

  useEffect(() => {
    if (firstRef.current) {
      firstRef.current = false;
      return;
    }
    opacity.setValue(0.35);
    Animated.timing(opacity, {
      toValue: 1,
      duration: 600,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [opacity, trigger]);

  return opacity;
}

/**
 * 顶部滑入（`lvin` 1.6s ease-out）
 *
 * 原型：
 *   `@keyframes lvin { 0%{background:#FFF4E5;transform:translateY(-8px);opacity:0}
 *                     25%{opacity:1;transform:none}
 *                     100%{background:transparent} }`
 *
 * RN 的 `backgroundColor` 不可用 native driver 驱动，
 * 而位移/透明度与背景色会合并到同一个 `Animated.View` 的 style 中，
 * 混用 driver 会触发 RN 的「native/JS driven 混用」告警，
 * 故此处三者统一使用 JS driver。
 */
export function useSlideInTop() {
  const opacity = useAnimValue(0);
  const translateY = useAnimValue(-8);
  const background = useAnimValue(0);

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 1600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
    Animated.timing(translateY, {
      toValue: 0,
      duration: 1600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
    Animated.timing(background, {
      toValue: 1,
      duration: 1600,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [background, opacity, translateY]);

  return useMemo(
    () => ({
      opacity,
      transform: [{ translateY }],
      backgroundColor: background.interpolate({
        inputRange: [0, 1],
        outputRange: ['#FFF4E5', 'rgba(255,244,229,0)'],
      }),
    }),
    [background, opacity, translateY],
  );
}

/* ------------------------------------------------------------------ *
 * 形变类动效
 * ------------------------------------------------------------------ */

/**
 * 折叠展开（原型 `grid-template-rows: 0fr → 1fr` transition .25s）
 * 用 height 插值实现等效效果。
 * @param open 是否展开
 * @param height 展开后的内容高度（px）
 */
export function useCollapse(open: boolean, height: number, duration = 250) {
  const value = useAnimValue(open ? 1 : 0);

  useEffect(() => {
    Animated.timing(value, {
      toValue: open ? 1 : 0,
      duration,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [duration, open, value]);

  return useMemo(
    () => ({
      /**
       * ⚠️⚠️ **2026-11-19 修复（APK 折叠点不开）** —— **未测量到高度时不能锁死 0**。
       *
       * ## 症状
       * 资产页「持仓分布」里 A股 / 港股 / 美股 的折叠，**APK 上点不开**（H5 正常）。
       *
       * ## 根因（Yoga 布局，非 JS 逻辑）
       * 折叠容器 `hmDrop` 带**确定的 `height`**（收起时 = 0）。
       * Yoga 计算子节点 flex basis 时，父容器主轴尺寸已确定 ⇒
       * 子节点 `hmDropInner` 的 flex basis 被压成父高度（= 0）
       * ⇒ `onLayout` 量到的内容高度**恒为 0** ⇒ `contentH` 永远是 0
       * ⇒ `outputRange: [0, 0]` ⇒ 无论点几次，展开高度都是 0 ⇒ **完全点不开**。
       *
       * （H5 用 CSS 排版，子元素按内容自然高度 ⇒ 正常。只有 APK 受影响。）
       *
       * ## 修复
       * 高度还没量出来（`height <= 0`）时**不要**把高度写死成 0：
       * - `open === true`  ⇒ **不设 `height`**（交给 Yoga 自然撑开），
       *   这样内容能被量到真实高度，`onLayout` 回填 `contentH` 后就能正常动画。
       * - `open === false` ⇒ 保持 `height: 0`（收起状态正确）。
       */
      height:
        height > 0
          ? value.interpolate({ inputRange: [0, 1], outputRange: [0, height] })
          : open
            ? undefined
            : 0,
      opacity: value.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0.6, 1] }),
      overflow: 'hidden' as const,
    }),
    [height, open, value],
  );
}

/**
 * 自适应高度折叠（原型 `grid-template-rows: 0fr → 1fr`）
 *
 * 与 `useCollapse` 的区别：无需事先知道内容高度，内部自动测量。
 * 适用于 FAQ 答案、费用明细等长度不固定的展开内容。
 *
 * @param open 是否展开
 * @param duration 过渡时长（原型 .25s）
 */
export function useCollapseAuto(open: boolean, duration = 250) {
  const value = useAnimValue(open ? 1 : 0);
  /** 测量到的内容高度 */
  const [contentH, setContentH] = useState(0);

  useEffect(() => {
    Animated.timing(value, {
      toValue: open ? 1 : 0,
      duration,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [duration, open, value]);

  const onLayout = useCallback(
    (h: number) => {
      if (h > 0 && Math.abs(h - contentH) > 1) setContentH(h);
    },
    [contentH],
  );

  const style = useMemo(
    () => ({
      /**
       * ⚠️⚠️ **2026-11-19 修复（APK 折叠点不开）** —— 与 `useCollapse` 同一根因。
       *
       * 高度还没量出来（`contentH === 0`）时**不能**把高度写死成 0，
       * 否则 `outputRange: [0, 0]` ⇒ 展开后高度恒为 0 ⇒ 点不开。
       *
       * - `open === true`  ⇒ 不设 `height`（交给 Yoga 自然撑开），
       *   让内容能被量到真实高度，回填 `contentH` 后即可正常动画。
       * - `open === false` ⇒ 保持 `height: 0`（收起状态正确）。
       */
      height:
        contentH > 0
          ? value.interpolate({ inputRange: [0, 1], outputRange: [0, contentH] })
          : open
            ? undefined
            : 0,
      opacity: value.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 0.7, 1] }),
      overflow: 'hidden' as const,
      /**
       * 必须是 `position: relative` —— 内层测量容器是绝对定位，
       * 需要一个非静态祖先来锚定（否则会飘到更外层祖先去）。
       */
      position: 'relative' as const,
    }),
    [contentH, open, value],
  );

  /**
   * ⚠️⚠️ **2026-11-19** —— 测量用的内层容器必须**绝对定位**。
   *
   * ## 为什么
   * 折叠容器 `Animated.View` 带**确定的 `height`**（收起时 = 0）。
   * Yoga 计算子节点 flex basis 时，父容器主轴尺寸已确定
   * ⇒ 子节点 flex basis 被压成父高度（= 0）
   * ⇒ `onLayout` 量到的内容高度**恒为 0** ⇒ 死锁（APK 专属，H5 走 CSS 不受影响）。
   *
   * **绝对定位**的子节点**不参与父容器的高度计算**
   * ⇒ 永远按内容自然高度布局 ⇒ `onLayout` 总能量到真实高度。
   *
   * 配合上面的 `height` 回退，展开动画即可正常工作。
   */
  const innerStyle = useMemo(
    () =>
      ({
        position: 'absolute' as const,
        left: 0,
        right: 0,
        top: 0,
      }) as const,
    [],
  );

  return { style, innerStyle, onLayout };
}

/**
 * 箭头旋转（`.hh-arr` / `.hm-ar` / `.fe-ar`：rotate 90deg → -90deg，transition .2s）
 *
 * ⚠️ 用户需求 24（资产页持仓分布箭头）：必须是「**自身反转**」，
 *    不能在动画过程中「向右偏」。
 *    原因是 rotate(90deg) → rotate(-90deg) 的插值会**经过 0deg**
 *    （箭头指向右侧），视觉上就是「向右偏一下」。
 *
 * 解决：把旋转固定在 90deg（`›` → 指向下方），再用 `scaleY: 1 → -1`
 * 做垂直镜像（`⌄` → `⌃`）—— 效果等同于 180° 自转，但**不经过右侧**。
 *
 * @param open 展开时为 true
 */
export function useChevron(open: boolean, duration = 200) {
  const value = useAnimValue(open ? 1 : 0);

  useEffect(() => {
    Animated.timing(value, {
      toValue: open ? 1 : 0,
      duration,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [duration, open, value]);

  return useMemo(
    () => ({
      transform: [
        {
          scaleY: value.interpolate({
            inputRange: [0, 1],
            outputRange: [1, -1],
          }),
        },
        { rotate: '90deg' },
      ],
    }),
    [value],
  );
}

/**
 * 开关滑块位移（`.tg:after` left 2px → 20px，transition .2s）
 */
export function useToggleKnob(on: boolean, duration = 200) {
  const value = useAnimValue(on ? 1 : 0);

  useEffect(() => {
    Animated.timing(value, {
      toValue: on ? 1 : 0,
      duration,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [duration, on, value]);

  return useMemo(
    () => ({
      transform: [{ translateX: value.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) }],
    }),
    [value],
  );
}

/**
 * 柱状图高度动画（`.bar i` transition height .6s cubic-bezier(.2,.8,.2,1)）
 * @param height 目标高度（px）
 */
export function useBarHeight(height: number, duration = 600) {
  const value = useAnimValue(0);

  useEffect(() => {
    Animated.timing(value, {
      toValue: height,
      duration,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      useNativeDriver: false,
    }).start();
  }, [duration, height, value]);

  return value;
}

/**
 * 二级页横向滑入 —— 对应原型 `.sub`（`components.css` L260-261）：
 *   `.sub { position:absolute; inset:0; background:var(--bg); z-index:20;
 *           display:flex; flex-direction:column;
 *           transform:translateX(100%); transition:transform .28s ease }`
 *   `.sub.in { transform:none }`
 *
 * ⇒ 二级页从**右向左覆盖**一级页；回退时反向（从左向右退出）。
 *
 * ⚠️ RN 原生 `native-stack` 只在 iOS/Android 有转场动画，
 *    Web 端（expo start --web）**完全没有动画** → 这里统一用 `Animated` 补齐，
 *    保证三端一致。
 *
 * @param visible 是否处于「已推入」状态
 * @param width  屏幕宽度（用于 translateX 位移量）
 */
export function useSubSlide(visible: boolean, width: number, duration = 280) {
  const value = useAnimValue(visible ? 1 : 0);

  useEffect(() => {
    Animated.timing(value, {
      toValue: visible ? 1 : 0,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [duration, value, visible]);

  return useMemo(
    () => ({
      transform: [
        {
          translateX: value.interpolate({
            inputRange: [0, 1],
            outputRange: [width, 0],
          }),
        },
      ],
    }),
    [value, width],
  );
}

/**
 * 底部弹层滑入（`.sheet` transform translateY(100%) → 0，transition .28s）
 *
 * ⚠️ 初始值必须是 **0**（而不是 `visible ? 1 : 0`）：
 *    弹层组件（如 `AuthScreen`）在挂载时 `visible` 已经是 `true`，
 *    若初始值取 1，则 `Animated.timing` 从 1 → 1，**完全没有滑入动效**
 *    （用户需求 26：邮箱登录 / 验证码登录弹窗要从下面往上滑出）。
 *
 * @param visible 是否可见
 * @param duration 动画时长（原型 .28s）
 * @param height 弹层实际高度（px）。未测量时用 420 兜底。
 */
export function useSheetSlide(visible: boolean, duration = 280, height = 0) {
  const value = useAnimValue(0);
  const { height: winH } = useWindowDimensions();

  useEffect(() => {
    Animated.timing(value, {
      toValue: visible ? 1 : 0,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [duration, value, visible]);

  /**
   * 位移量 = 弹层自身高度（未知时用屏幕高度的 60% 兜底）
   * ⇒ 完全从屏幕底部滑入（原型 `.sheet{ transform:translateY(100%) }`）。
   */
  const dist = height > 0 ? height : Math.round(winH * 0.6);

  return useMemo(
    () => ({
      transform: [
        {
          translateY: value.interpolate({
            inputRange: [0, 1],
            outputRange: [dist, 0],
          }),
        },
      ],
    }),
    [dist, value],
  );
}

/**
 * 遮罩淡入淡出（`.mask` opacity 0 → 1，transition .25s）
 *
 * ⚠️ 初始值固定为 **0** —— 与 `useSheetSlide` 同理：
 *    弹层组件挂载时 `visible` 已是 `true`，若初始值取 1 则不会有淡入动效。
 */
export function useMaskFade(visible: boolean, duration = 250) {
  const value = useAnimValue(0);

  useEffect(() => {
    Animated.timing(value, {
      toValue: visible ? 1 : 0,
      duration,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [duration, value, visible]);

  return value;
}

/**
 * 播客进度条（`podp` 90s linear forwards）
 * @returns 0% → 100% 的宽度插值
 */
export function usePodcastProgress(playing: boolean, duration = 90000) {
  const value = useAnimValue(0);

  useEffect(() => {
    if (playing) {
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start();
    }
  }, [duration, playing, value]);

  return useMemo(
    () => value.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
    [value],
  );
}

/**
 * 元素淡入（用于列表项进入动画）
 */
export function useFadeIn(delay = 0, duration = 300) {
  const value = useAnimValue(0);

  useEffect(() => {
    Animated.timing(value, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [delay, duration, value]);

  return value;
}

/* ------------------------------------------------------------------ *
 * 开户落地页（`.oa-landing`）—— 原型 `20261102.html` L1140-1226
 * ------------------------------------------------------------------ */

/**
 * 入场动画 `enter`（原型 `@keyframes enter`）
 *
 * ```
 * @keyframes enter{
 *   from{ opacity:0; transform:translateY(16px) }
 *   to  { opacity:1; transform:none }
 * }
 * ```
 * 原型用法：`.oa-landing .title{ animation:enter .7s cubic-bezier(.2,.8,.2,1) both }`
 *   `.cta{ ... animation:enter .8s cubic-bezier(.2,.8,.2,1) both .2s }`
 *   `.login{ ... animation:enter .8s ... both .25s }`
 *   `.advisor{ ... animation:enter .8s ... both .3s }`
 *
 * ⚠️ `useNativeDriver: false` —— `opacity` + `translateY` 混用时
 *    RN 原生驱动要求 style 里不能有非 transform 属性；这里统一用 JS 驱动，
 *    三端（Web / iOS / Android）表现一致。
 *
 * @param delay 入场延迟（ms），对应原型的 `animation-delay`
 * @param duration 时长（ms），对应原型的 `animation-duration`
 */
export function useOaEnter(delay = 0, duration = 800) {
  const value = useAnimValue(0);

  useEffect(() => {
    Animated.timing(value, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      useNativeDriver: false,
    }).start();
  }, [delay, duration, value]);

  return useMemo(
    () => ({
      opacity: value,
      transform: [
        {
          translateY: value.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }),
        },
      ],
    }),
    [value],
  );
}

/**
 * 悬浮动画 `float`（原型 `@keyframes float`）
 *
 * ```
 * @keyframes float{
 *   0%,100%{ transform:translateY(0) rotate(0) }
 *   50%    { transform:translateY(-6%) rotate(-3deg) }
 * }
 * ```
 * 原型用法：`.oa-landing .arrow{ animation:float 3.2s ease-in-out infinite .9s }`
 *
 * ⚠️ 箭头的 Y 位移是**百分比**（`-6%` = 自身高度的 -6%）。
 *    RN 无法对 `translateY` 做百分比插值 ⇒ 换算成绝对像素：
 *    `translateY: -6% × 箭头高度`，`rotate: -3deg`。
 *
 * @param height 元素自身高度（px），用于把 `-6%` 换算成像素
 * @param duration 周期（ms），原型 3200
 * @param delay 首次延迟（ms），原型 900
 */
export function useOaFloat(height: number, duration = 3200, delay = 900) {
  const value = useAnimValue(0);

  useEffect(() => {
    value.setValue(0);
    const anim = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: false,
      }),
    );
    // 原型有 `animation-delay: .9s` ⇒ 先等一下再开始循环
    const timer = setTimeout(() => anim.start(), delay);
    return () => {
      clearTimeout(timer);
      anim.stop();
    };
  }, [delay, duration, value]);

  const dy = -0.06 * height;

  return useMemo(
    () => ({
      transform: [
        {
          translateY: value.interpolate({
            inputRange: [0, 0.5, 1],
            outputRange: [0, dy, 0],
          }),
        },
        {
          rotate: value.interpolate({
            inputRange: [0, 0.5, 1],
            outputRange: ['0deg', '-3deg', '0deg'],
          }),
        },
      ],
    }),
    [dy, value],
  );
}

/**
 * 漂浮动画 `drift`（原型 `@keyframes drift`）
 *
 * ```
 * @keyframes drift{
 *   0%,100%{ translate:0 0 }
 *   50%    { translate:0 -1.6cqw }
 * }
 * ```
 * 原型用法：
 *   `.coin.l{ ... animation:drift 6s ease-in-out infinite }`
 *   `.coin.r{ ... animation:drift 5s ease-in-out infinite -2s }`
 *
 * ⚠️ 原型用 CSS 独立的 `translate` 属性（不覆盖 `transform`），
 *    所以金币的 `rotate(-18deg)` 保留 ⇒ RN 里要**同时**给 rotate + translateY。
 *
 * @param dy 漂移距离（px），原型 `-1.6cqw`（1cqw = 容器宽 1%）
 * @param duration 周期（ms）
 * @param delay 首次延迟（ms），原型金币 r 为 -2000
 */
export function useOaDrift(dy: number, duration = 6000, delay = 0) {
  const value = useAnimValue(0);

  useEffect(() => {
    value.setValue(0);
    const anim = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: false,
      }),
    );
    const timer = delay > 0 ? setTimeout(() => anim.start(), delay) : (anim.start(), null);
    return () => {
      if (timer) clearTimeout(timer);
      anim.stop();
    };
  }, [delay, duration, value]);

  return useMemo(
    () => ({
      transform: [
        {
          translateY: value.interpolate({
            inputRange: [0, 0.5, 1],
            outputRange: [0, dy, 0],
          }),
        },
      ],
    }),
    [dy, value],
  );
}
