/**
 * 下单面板（弹层）—— 对应原型
 *   组件/弹层/42_下单面板·A股限价.html
 *   组件/弹层/43_下单面板·港股市价.html
 *
 * 原型结构（`index.html` 的 `tsRender()`）：
 *   .ts-top   .ts-sd(买入/卖出) + .ts-ty(限价单/市价单)
 *   .frow.ts-stk  股票行（名称+代码 / 点击切换股票 / 最新价 + 涨跌幅）
 *   .fi  价格（输入 + .ts-step 减/加）
 *   .fi  数量（输入 + .ts-step 减/加）
 *   .opts.ts-q  1/4 1/3 1/2 全仓
 *   .kvr  最大可买入 / 预估金额
 *   .ob.num.ts-ob  十档盘口（买1 卖1 买2 卖2 …）—— 点击填入价格
 *   .pbtn  买入/卖出
 *   .sub2  模拟交易提示
 *
 * 交互（与原型 `tsSetP` / `tsStep` / `tsQty` / `tsSubmit` 完全一致）：
 *   - 盘口点击填价；港美股点击提示「仅支持市价单」
 *   - 市价单时点击盘口自动切回限价单（A 股）
 *   - 价格步进：≥100 → 0.1；≥10 → 0.01；否则 0.001
 *   - 数量步进 ±100
 *   - 提交前校验：价格/数量 > 0、可买资金、可卖持仓
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { useToast, ToastHost } from '../components/toast';
import { StockPickerSheet } from '../components/StockPickerSheet';
import { ALL_QUOTES, MARKET_RULES, findQuote } from '../data/quotes';
import {
  HOLDINGS,
  WALLET,
  HOLDING_LOCKS,
  WALLET_SETTLE_AT,
  walletBuyable,
  walletPendingSettle,
} from '../data/funds';
import { useAppStore } from '../store/useAppStore';
import { fx, fmtMoney, fmtPercent, normalizeDigits } from '../utils/format';
import { permOk, permDeniedText } from '../utils/tradePerm';
import { getMarketSessionByServerTime } from '../utils/marketSession';
import { useLiveQuote } from '../hooks/useLiveQuotes';
import { useRemoteOrderBook, useFundsVersion } from '../hooks/useRemoteData';
import { isAuditMode } from '../utils/audit';
import { applyRemoteQuotes, applyRemotePositions, applyRemoteWallet } from '../api/remoteCache';
import * as api from '../api';
import type { ApiOrderCalc, ApiTradeRule } from '../api/types';
import { useFlash, useMaskFade, useSheetSlide } from '../hooks/useAnimations';
import { ScalePressable, FadePressable } from '../components/press';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey } from '../types/market';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Trade'>;

type OrderType = 'limit' | 'market';

/**
 * 每手股数（最小交易单位）—— 用户需求 7。
 *   A 股 100 股 / 港股 100 股 / 美股 1 股（可零股交易）。
 */
const LOT_SIZE: Record<MarketKey, number> = {
  CN: 100,
  HK: 100,
  US: 1,
};

/**
 * 按「每手」向下取整的数量换算。
 *
 * ⚠️ 卖出时允许**一次性卖出零股**（A股允许卖出不足 1 手的余额），
 *    所以卖出场景不做「至少 1 手」的兜底。
 */
function toLot(rawShares: number, lotSize: number): number {
  if (!(rawShares > 0)) return 0;
  return Math.floor(rawShares / lotSize) * lotSize;
}

/** 快捷仓位对应的资金 / 持仓占比 */
const QUICK_FACTION: Record<string, number> = {
  '1/4': 1 / 4,
  '1/3': 1 / 3,
  '1/2': 1 / 2,
  全仓: 1,
};

export function TradeScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { height: SCREEN_H } = useWindowDimensions();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  /**
   * ⚠️ 用 `findQuote()`：行业板块的成分股不在主行情表 `QUOTES` 里
   *   （见 `src/data/sectorStocks.ts`），从个股详情页跳转过来时必须能取到。
   *
   * ⚠️⚠️ **2026-11-19 修复** —— `code` **不能**依赖 `findQuote()` 才有值！
   *
   * 旧实现：`useState(initial?.code ?? '')` —— 行情表里**还没这只票**时
   *   `initial` 为 `undefined` ⇒ `code` 恒为 `''`
   *   ⇒ 面板显示「点击选择股票」、`heldQty` 恒 0 ⇒ **快捷仓位全是 0**。
   *
   * ⇒ 现在直接用 `route.params.code`（后端持仓/详情页传的是纯代码），
   *   行情由下面的 effect **补拉**。
   */
  const paramCode = route.params?.code ?? '';
  const initial = paramCode ? findQuote(paramCode) : undefined;
  const [mk, setMk] = useState<MarketKey>(
    initial?.mkt ?? ((route.params?.market as MarketKey | undefined) ?? 'CN'),
  );
  const [side, setSide] = useState<'buy' | 'sell'>(route.params?.side ?? 'buy');
  const [code, setCode] = useState(paramCode);
  const [price, setPrice] = useState(initial ? String(initial.p) : '');
  const [qty, setQty] = useState('100');
  const [pickerVisible, setPickerVisible] = useState(false);
  const [orderType, setOrderType] = useState<OrderType>(
    /**
     * ⭐⭐⭐ **2026-11-29 修复** —— `MARKET_RULES[initial.mkt]` **可能越界**。
     *
     * ## 用户反馈
     *
     * > 「来回点击持仓弹出买卖框，2~3 次就会弹出页面加载失败」
     *
     * ## 根因
     *
     * `initial.mkt` 来自行情表 / 持仓数据，**不保证**是 `CN | HK | US`
     * （老后端 `market` 是自由文本，`normMarket` 兜底后仍可能异常）。
     * ⇒ `MARKET_RULES[initial.mkt].limit` 读 `undefined.limit`
     * ⇒ **抛 TypeError** ⇒ 冒泡到根边界 ⇒ 整屏「页面加载失败」。
     *
     * ⇒ 现在：**可选链**（`?.`）+ **兜底**（`?? MARKET_RULES.CN`）⇒ 不再抛错。
     */
    initial && !MARKET_RULES[initial.mkt]?.limit ? 'market' : 'limit',
  );
  /** ⚠️ **后端接入** —— 下单中 */
  const [submitting, setSubmitting] = useState(false);

  /**
   * ⚠️ **2026-11-19** —— 补拉当前标的的行情。
   *
   * 全市场行情只覆盖前 200 只（后端分页），持仓股（如 `605378`）常常**不在里面**
   * ⇒ `findQuote(code)` 返回 `undefined` ⇒ 面板没有名称 / 价格。
   *
   * ⇒ 打开面板时用 `codes=<code>` **精确补拉一次**（同 `DetailScreen` 的做法）。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    if (!code) return undefined;
    let alive = true;
    api.market.fetchQuotes(undefined, [code]).then(
      (list) => {
        if (!alive) return;
        applyRemoteQuotes(list ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [code]);

  const addOrder = useAppStore((s) => s.addOrder);
  const logged = useAppStore((s) => s.user.logged);
  const opened = useAppStore((s) => s.account.opened);
  /** 交易权限（港股 / 美股）—— 提交时校验「权益不足」 */
  const tradePerms = useAppStore((s) => s.account.tradePerms);

  const q = findQuote(code);
  /**
   * ⭐⭐⭐ **2026-11-29 修复** —— `mk` 也可能**不在** `MARKET_RULES` 里。
   *
   * `mk` 的初值来自 `initial?.mkt`（行情表）**或** `route.params.market`
   * ⇒ 两者都**不保证**是合法的 `CN | HK | US`
   * ⇒ `MARKET_RULES[mk].limit` 会抛 TypeError ⇒ 整屏崩。
   *
   * ⇒ 现在：**兜底到 `MARKET_RULES.CN`**（A 股规则）⇒ 不再抛错。
   */
  const rules = MARKET_RULES[mk] ?? MARKET_RULES.CN;

  /**
   * ⚠️ **后端接入** —— 交易规则（`GET /trade/rules`）。
   *
   * 后端返回 `[{market, allowLimit, allowMarketOrder, ipo, margin}]`。
   *
   * ⚠️ **后端当前 500**：`10500 method not exist:think\db\Query->smrzInfo`
   *   （后端 DB 层缺陷，非前端问题）⇒ 拉取失败时保留本地 `MARKET_RULES`。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteRules, setRemoteRules] = useState<ApiTradeRule[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.trade
      .fetchTradeRules()
      .then((r) => {
        if (alive) setRemoteRules(r ?? []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  /** 后端规则覆盖本地规则（仅当后端明确给出该市场的记录时） */
  const rr = remoteRules.find((x) => x.market === mk);
  /** 是否允许限价单 —— 后端优先，回退本地 `MARKET_RULES` */
  const limitEnabled = rr ? rr.allowLimit : rules.limit;
  const isLimit = orderType === 'limit' && limitEnabled;
  /**
   * 是否「仅支持市价单」。
   *
   * ⚠️ 用户需求 5：**港股 / 美股去掉限价单按钮，只能市价交易**
   *    （前端提交限价单后由后端延迟 3~10 秒撮合）。
   *    ⇒ `MARKET_RULES` 里 HK / US 的 `limit` 为 `false`
   *      ⇒ `marketOnly` 对港美股恒为 `true`。
   */
  const marketOnly = !limitEnabled;

  /** 实时行情（价格随行情跳动并闪烁） */
  const live = useLiveQuote(code || '');
  const livePrice = q ? live.p || q.p : 0;
  const flash = useFlash(livePrice);

  /**
   * ⚠️ **2026-11-17** —— 拉真实持仓（可卖数量来源）。
   *
   * 之前本页**不拉 `/fund/positions`** ⇒ `HOLDINGS` 一直空
   * ⇒ `heldQty` 恒 0 ⇒ **「可卖 0 股」**。
   *
   * ⭐⭐⭐ **2026-11-29 修复 —— 去掉本 Hook 的 `useRemoteFunds()`**。
   *
   * ## 为什么
   *
   * `TradeScreen` 是**透明弹层**，它下面的 `OpenScreen`（持仓分布）
   * **本来就在拉** `/fund/positions`。
   *
   * 而 `applyRemotePositions()` 的第一件事就是：
   * ```ts
   * HOLDINGS.length = 0;   // ← 先清空
   * for (const p of positions) HOLDINGS.push(...)   // ← 再写入
   * ```
   *
   * ⇒ **两个页面同时在拉** ⇒ 一个清空、另一个还没写完
   * ⇒ `HOLDINGS` 有**一瞬间是空的** ⇒
   *    `heldQty`（可卖数量）算成 **0** ⇒ **下单会被后端拒**。
   *
   * ⇒ 现在：`TradeScreen` **只订阅版本号**（`useFundsVersion()`），
   *    数据由底层页面负责拉 ⇒ **不会有清空窗口**。
   */
  const fundsVersion = useFundsVersion();

  /** 原型 `.mask` 遮罩淡入（.25s）与 `.sheet` 滑入（.28s） */
  const maskOpacity = useMaskFade(true, 250);
  const slide = useSheetSlide(true, 280);

  /**
   * ⚠️ 用户需求 7：快捷仓位（1/4 / 1/3 / 1/2 / 全仓）与「最大可买入 / 最大可卖出」
   *   必须**按可用资金 / 持仓实时推算**，不能写死。
   *
   * 口径：
   *   - 可用资金：与「我的资产」一致（`WALLET`：CNY 20,000 / HKD 25,000 / USD 3,000）
   *   - 持仓数量：取自 `HOLDINGS`（当前标的的合计持股）
   *   - 最小交易单位（每手）：A股 100 股 / 港股 100 股 / 美股 1 股
   *   - 计算结果按「每手」向下取整（A股必须 100 股整数倍）
   */
  /** 每手股数（最小交易单位）—— ⭐ 2026-11-29 兜底（`mk` 可能非法） */
  const lotSize = LOT_SIZE[mk] ?? LOT_SIZE.CN;
  /**
   * ⚠️ **2026-11-14 P2-3** —— `available`（可用资金）移到下面，
   *   改为**优先用后端 `availableCash`**（见下文）。
   */
  /** 当前标的的合计持股（可卖数量来源） */
  const heldQty = useMemo(
    () => HOLDINGS.filter((h) => h.code === code).reduce((sum, h) => sum + h.qty, 0),
    /**
     * ⚠️ **2026-11-17** —— 补 `fundsVersion` 依赖。
     *
     * 原先是 `[code]` ⇒ 后端持仓到达后 **memo 不重算**
     * ⇒ 「可卖 0 股」⇒ 用户**卖不出**已有持仓。
     */
    [code, fundsVersion],
  );

  /**
   * 下单参考价
   *
   * ⚠️ **2026-11-14 P0 修复** —— **限价单必须用用户输入的价格**。
   *
   * 原实现（`const tradePrice = livePrice;` + `const p = isLimit ? livePrice : livePrice;`）
   * 存在两个严重问题：
   *   ① 用户在「限价单」里输入 10.00，提交给后端的却是**实时价**（如 12.30）
   *      ⇒ 用户以为自己挂的是 10 元的单，实际挂的是 12.3 元的单 —— **欺诈性 UI**；
   *   ② `isLimit ? livePrice : livePrice` 两个分支完全相同 ⇒ 限价/市价**毫无区别**，
   *      却显示两个按钮骗用户。
   *
   * ⇒ 现在：
   *   - 限价单：用**用户输入价**（无效时回落到实时价）；
   *   - 市价单：用实时价。
   *   提交时 `type` 与 `price` **保持语义一致**（限价传限价、市价传市价）。
   *
   * 依据：原型 `20261102.html` L2018
   *   `p = TS.type==='市价单' ? x.p : +document.getElementById('tp').value`
   *
   * ⚠️ **2026-11-14 用户确认** —— 后端对 A 股 `type=limit` 会**按实时价撮合**
   *   （见 `docs/后端接口需求文档.md`「A股限价单按市价成交」⇒ 忽略 `price`）。
   *   ⇒ **实际成交价与委托价不一致是既定业务规则，不是缺陷**，前端不做处理。
   *   前端的职责只是**如实提交用户输入的委托价**（不再偷偷替换成实时价）。
   */
  const limitPrice = Number(price) || 0;
  const tradePrice = isLimit ? (limitPrice > 0 ? limitPrice : livePrice) : livePrice;

  /**
   * ⚠️ **2026-11-14 P0 修复** —— 预估金额必须按**实际提交价**计算。
   *   原来用 `refPrice`（实时价）⇒ 限价单输入 10 元、实时价 12.3 元时，
   *   预估金额显示的是 12.3×N，与实际委托金额不符 ⇒ 误导用户。
   */
  const amount = tradePrice * (Number(qty) || 0);

  /**
   * ⚠️ **2026-11-14 P2-3 修复** —— 下单额度**完全以��端为准**。
   *
   * ## 原问题
   *
   * 旧代码只在后端返回**非零**时才用后端值：
   * ```ts
   * if (calc && calc.maxBuyQty && calc.maxBuyQty > 0) return calc.maxBuyQty;
   * // ↓ 否则回退本地推算（用 WALLET）
   * ```
   * ⇒ 后端返回 `0`（**真实无余额**）时，前端反而回退到本地静态钱包
   *   ⇒ 显示「最大可买入 130 股」，用户照着下单
   *   ⇒ 后端返 `42201 可用资金不足` ⇒ **「界面说能买，提交却被拒」**。
   *
   * ## 现在的规则
   *
   * - `calcLoaded === true`（后端**成功应答**）⇒ **完全信任后端**，
   *   包括 `0`（0 就是「真的一股都买不起」）。
   * - `calcLoaded === false`（请求失败 / 审计模式）⇒ 才回退本地推算。
   *
   * ⚠️ 用独立的 `calcLoaded` 标记，而不是看 `maxBuyQty === 0` ——
   *   否则无法区分「后端说 0」和「后端没应答」。
   */
  const [calc, setCalc] = useState<ApiOrderCalc | null>(null);
  /** 后端**成功应答**过（即使是全 0） */
  const [calcLoaded, setCalcLoaded] = useState(false);
  /**
   * ⚠️ **2026-11-23 修复** —— 拉取可买/可卖数量时**必须传 `side`**。
   *
   * 后端 `GET /trade/orders/calc` 不传 `side` 时**按买入处理**
   * ⇒ 卖出时 `availableQty` / `maxSellQty` 恒为 0
   * ⇒ **「上一交易日买入的涨停板卖不出去」**（用户反馈）。
   *
   * ⇒ 现在依赖 `side`，切换「买入 / 卖出」时**重新拉取**。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.trade
      .fetchOrderCalc(code, mk, side)
      .then(
        (r) => {
          if (!alive) return;
          setCalc(r);
          setCalcLoaded(true);
        },
        () => {
          /* 请求失败 ⇒ 保持 calcLoaded=false ⇒ 回退本地推算 */
        },
      );
    return () => {
      alive = false;
    };
  }, [code, mk, side]);

  /**
   * ⭐⭐⭐ **2026-11-26** —— **可买资金**（买入用）。
   *
   * ## 后端口径（已含在途，**前端不要再加**）
   *
   * 后端 `GET /fund/wallet` / `GET /trade/orders/calc`（2026-11-26 起）：
   * ```
   * total        = 在途 + 可取 + 冻结
   * available    = 余额 + 在途      ← 买入用
   * withdrawable = 余额             ← 提现用
   * ```
   *
   * ⚠️ **2026-11-25 的实现已回退** —— 当时后端 `available` **不含**在途，
   *    所以前端自己加了 `pendingSettle`。现在后端已含 ⇒ 再加就是**重复计算**。
   *
   * ⇒ 现在直接用后端 `calc.availableCash`（已含在途），
   *   与「可买资金」口径一致（实测 `api.hoor8.cn`：`availableCash = 127163.68`
   *   = 余额 126043.29 + 在途 1120.39 ✅）。
   *
   * ## 真实交收制度（用户 2026-11-25 确认）
   *
   * - A股：卖出资金**当天可继续买票**，T+1 限制的是**提现**（收盘清算、次日交收）
   * - 港股：卖出资金**当天可继续买票**，T+2 限制的是**提现**
   * - 美股：卖出资金**当天可继续买票**，T+1 限制的是**提现**
   *
   * ⇒ 三个市场的**买入**都不该被在途资金卡住（同花顺/富途/盈透皆如此）。
   * ⇒ **可取资金**（提现）用后端 `withdrawable`（= 余额，**不含在途**）。
   */
  const available = useMemo(() => {
    const base =
      calcLoaded && calc && Number.isFinite(calc.availableCash)
        ? calc.availableCash
        : WALLET[mk === 'CN' ? 'CNY' : mk === 'HK' ? 'HKD' : 'USD'];
    /** ⚠️ 后端 `available` 已含在途 ⇒ 这里**不要**再加 `pendingSettle` */
    return walletBuyable(mk === 'CN' ? 'CNY' : mk === 'HK' ? 'HKD' : 'USD', base);
    /**
     * ⚠️ **必须依赖 `fundsVersion`** —— `WALLET` / `WALLET_PENDING_SETTLE`
     *   都是**可变对象**（后端数据到达时原地改写），不是新的引用。
     *   ⇒ 不依赖版本号 ⇒ 后端钱包到达后 memo 不重算 ⇒ 可买资金还是旧值。
     */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc, calcLoaded, mk, fundsVersion]);

  /**
   * ⭐⭐ **2026-11-25** —— 在途资金（显示用）—— 让用户知道「多出来的可用资金从哪来」。
   *
   * ⚠️ 依赖 `fundsVersion`（`WALLET_PENDING_SETTLE` 是可变对象，原地改写）。
   */
  const pendingSettle = useMemo(
    () => walletPendingSettle(mk === 'CN' ? 'CNY' : mk === 'HK' ? 'HKD' : 'USD'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mk, fundsVersion],
  );
  /** 在途资金的交收时间（提现时点） */
  const settleAt = useMemo(
    () => WALLET_SETTLE_AT[mk === 'CN' ? 'CNY' : mk === 'HK' ? 'HKD' : 'USD'] ?? 0,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mk, fundsVersion],
  );

  /**
   * 最大可买入（股）—— **后端优先**。
   *
   * ⚠️ **2026-11-26** —— 后端 `maxBuyQty` 现在**已按含在途的 `availableCash` 算**
   *   （实测 `api.hoor8.cn`：`availableCash=127163.68` ⇒ `maxBuyQty=2900`），
   *   ⇒ **不再需要前端本地推算**（2026-11-25 的本地推算已回退）。
   *
   * ⇒ 后端优先；后端没给（`calc` 未加载）时才按可买资金本地推算。
   */
  const maxBuyQty = useMemo(() => {
    if (calcLoaded && calc) return Math.max(0, calc.maxBuyQty ?? 0);
    if (!(tradePrice > 0)) return 0;
    const n = toLot(available / tradePrice, lotSize);
    // 不足 1 手但资金足够买 1 手 → 取 1 手
    if (n === 0 && available >= tradePrice * lotSize) return lotSize;
    return n;
  }, [available, tradePrice, lotSize, calc, calcLoaded]);

  /**
   * 最大可卖出（股）—— **按持仓数量**。
   *
   * ⚠️ **2026-11-19 修复** —— 之前直接用后端 `maxSellQty`，
   *    而后端在 **T+1 锁定** 时返回 **0**
   *    （实测：`availableQty=0 / maxSellQty=0 / pendingUnlockQty=1000`）
   *    ⇒ 页面显示「最大可卖出 0 股（持仓）」⇒ 用户明明有 1000 股却卖不出。
   *
   * ⇒ 现在口径统一为**持仓数量**（后端有非零值时仍以后端为准）。
   */
  const maxSellQty = useMemo(() => {
    if (calcLoaded && calc && (calc.maxSellQty ?? 0) > 0) return calc.maxSellQty ?? 0;
    const n = toLot(heldQty, lotSize);
    return n === 0 ? heldQty : n;
  }, [heldQty, lotSize, calc, calcLoaded]);

  /**
   * 卖出基数（快捷仓位 1/4 / 1/3 / 1/2 / 全仓 用）—— **持仓数量**。
   *
   * ⚠️ **2026-11-19 修复** —— 之前用后端 `availableQty`：
   * ```ts
   * const sellableQty = calc.availableQty;   // ← T+1 锁定时 = 0
   * const n = toLot(sellableQty * frac, lotSize);  // ⇒ 全部算成 0
   * ```
   * ⇒ 用户点 1/4 / 1/3 / 1/2 / 全仓，**数量直接显示 0**（按钮完全没用）。
   *
   * ⇒ 现在**按持仓股票数**计算占比（后端可卖为 0 时也能给出数量），
   *    真正的可卖限制交由**后端下单接口**判定（T+1 / 冻结由后端最清楚）。
   */
  const sellBaseQty = useMemo(() => {
    /** 后端可卖数量（> 0 时更准确） */
    if (calcLoaded && calc && (calc.availableQty ?? 0) > 0) return calc.availableQty ?? 0;
    /** 否则用持仓数量 */
    return heldQty;
  }, [calc, calcLoaded, heldQty]);

  /**
   * T+1 锁定股数（来自 `GET /fund/positions` 的 `lockedQty`）。
   *
   * ⚠️ 2026-11-19：快捷仓位改成「按持仓算」后，需要提示用户
   *   「显示的是持仓，其中一部分今天还不能卖」。
   */
  const lockedQty = useMemo(() => {
    const l = HOLDING_LOCKS[code];
    return l?.lockedQty ?? 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, fundsVersion]);

  /** T+1 解锁日期（`YYYY-MM-DD`） */
  const unlockDate = HOLDING_LOCKS[code]?.unlockDate ?? '';

  const ccy = mk === 'CN' ? 'CNY' : mk === 'HK' ? 'HKD' : 'USD';
  const sideColor = side === 'buy' ? up : down;

  /**
   * 十档盘口 —— **纯后端**（`GET /market/orderbook/{code}`）。
   *
   * ⚠️ **2026-11-12：已删除伪造盘口** ——
   *    之前用 `livePrice * (0.995 / 0.99 / …)` 与写死的量
   *    （`[60, 92, 86, 44, 24]`）**凭空捏造**十档买卖盘，
   *    页面上显示的是**根本不存在的挂单**。
   * ⇒ 现在只显示后端返回的真实档位；后端没返回就**不显示盘口区块**。
   */
  const { bids: bookBids, asks: bookAsks } = useRemoteOrderBook(code);
  const book = useMemo(() => {
    const bids = bookBids.map((b, i) => ({
      label: `买${i + 1}`,
      price: b.price,
      vol: b.volume,
      dir: 'bid' as const,
    }));
    const asks = bookAsks.map((a, i) => ({
      label: `卖${i + 1}`,
      price: a.price,
      vol: a.volume,
      dir: 'ask' as const,
    }));
    /**
     * ⚠️⚠️ **2026-11-29 修复（P0）—— 盘口合并会产出 `undefined` ⇒ 整页崩**。
     *
     * ## 症状
     * 用户反馈：点「买入」⇒ 弹出「页面加载失败 · 该页面的数据格式异常，已为你拦截」。
     *
     * ## 根因
     * 旧写法：
     * ```ts
     * return bids.flatMap((b, i) => [b, asks[i]]);
     * ```
     * ⇒ 当 **`asks` 比 `bids` 短**（单边盘口）时，`asks[i]` 是 `undefined`
     * ⇒ 数组里混入 `undefined`
     * ⇒ 渲染时 `b.label` / `b.price` 抛 `TypeError: Cannot read properties of undefined`
     * ⇒ **整个 ErrorBoundary 接管**。
     *
     * ## 为什么现在一定会触发
     * 后端 2026-11-28 的「五档只有买盘没有卖盘」修复**故意返回单边盘口**
     * （腾讯兜底按边合并，空的一边就是空）
     * ⇒ 后端 `bids=5 / asks=0` 是**正常返回**
     * ⇒ 前端必须能扛住「两边长度不等」。
     *
     * ## 修法
     * 1. **过滤掉 `undefined`**（`asks[i]` 可能不存在）；
     * 2. **两边长度不等时按各自长度取**，不再假设 `asks[i]` 一定存在。
     */
    const merged: {
      label: string;
      price: number;
      vol: number;
      dir: 'bid' | 'ask';
    }[] = [];
    const n = Math.max(bids.length, asks.length);
    for (let i = 0; i < n; i += 1) {
      const b = bids[i];
      const a = asks[i];
      if (b) merged.push(b);
      if (a) merged.push(a);
    }
    return merged;
  }, [bookBids, bookAsks]);

  /** 提交（原型 `tsSubmit`） */
  const submit = async () => {
    if (!logged) {
      navigation.navigate('Auth');
      showToast('请先登录');
      return;
    }
    /**
     * ⚠️ **2026-11-15 用户需求** —— 「非交易时间内，无法买入 / 无法卖出」。
     *
     * ⇒ 提交前按**该股票所属市场**的真实交易时段判断：
     *    - 不在交易时段 ⇒ 买入提示「非交易时间内，无法买入」
     *                 ⇒ 卖出提示「非交易时间内，无法卖出」
     *
     * ⚠️ 时段判定复用 `src/utils/marketSession.ts`
     *    （与「交易中 / 已收盘」文案同一套规则，不会两处打架）。
     *
     * ⚠️ **放在「请先完成开户」之前** —— 时段是**市场级**硬约束，
     *    用户最需要知道的就是「现在不能交易」，
     *    不该被开户状态挡住。
     */
    const sess = getMarketSessionByServerTime(mk);
    /**
     * ⚠️ **2026-11-23 修复** —— **集合竞价期间允许下单**。
     *
     * 之前 `sess.open` 在 `09:15-09:25`（开盘集合竞价）恒为 `false`
     * ⇒ 弹出「非交易时间内，无法卖出」⇒ **完全无法下单**
     * ⇒ 用户反馈「集合竞价期间无法卖出上一个交易日买入的涨停板」。
     *
     * 事实：A 股开盘集合竞价（09:15-09:25）与收盘集合竞价（14:57-15:00）
     * **本来就接受委托申报**（09:20 后不可撤单）⇒ 前端不应拦。
     *
     * ⇒ 现在 `sess.open === true` 时**放行**（`marketSession.ts` 已把
     *    集合竞价判为 `open: true`）。
     */
    if (!sess.open) {
      showToast(
        side === 'buy' ? '非交易时间内，无法买入' : '非交易时间内，无法卖出',
      );
      return;
    }
    if (!opened) {
      showToast('请先完成开户');
      return;
    }
    if (!q) return;
    /**
     * ⚠️ 用户需求：**港股 / 美股未开通交易权限时，买入、卖出都提示「权益不足」。**
     *
     * 对应原型 `20261106.html` L1934 `tsSubmit()`：
     *   `if(!permOk(Q[TS.k].mkt)){ closeSheet(); toast('请先申请开通'+n+'交易权限'); ... }`
     *
     * ⚠️ 这是**最后一道防线** —— 面板内可以切换股票，
     *    所以点击「买入 / 卖出」时的拦截之外，提交时必须再校验一次。
     */
    if (!permOk(q.mkt, tradePerms)) {
      showToast(permDeniedText(q.mkt));
      navigation.goBack();
      setTimeout(() => {
        navigation.navigate('TradePermission');
      }, 400);
      return;
    }
    /**
     * ⚠️ **2026-11-14 P0 修复** —— 提交价格必须与**订单类型语义一致**。
     *
     * 原实现 `const p = isLimit ? livePrice : livePrice;`
     * ⇒ 两个分支完全相同，限价单实际按实时价提交
     *   （用户输入 10 元，提交的却是 12.3 元）⇒ 欺诈性 UI。
     *
     * 现在：限价单用用户输入价，市价单用实时价。
     *
     * ⚠️ **2026-11-14 用户确认** —— 后端 A 股 `type=limit` 按**实时价撮合**
     *   （忽略 `price`）⇒ 成交价与委托价不一致是**既定业务规则**，前端不处理。
     */
    const p = tradePrice;
    const n = Number(qty) || 0;
    if (!(p > 0 && n > 0)) {
      showToast('请输入正确的价格和数量');
      return;
    }
    /**
     * ⚠️ 限价单必须有**有效的用户输入价**（不能是空 / 0 / 非法值）。
     */
    if (isLimit && !(limitPrice > 0)) {
      showToast('请输入限价单价格');
      return;
    }
    /** A 股每手 100 股 —— 数量必须是每手的整数倍 */
    if (mk === 'CN' && n % lotSize !== 0) {
      showToast(`A 股委托数量必须是 ${lotSize} 股的整数倍`);
      return;
    }
    if (side === 'buy' && p * n > available) {
      showToast(`${ccy} 余额不足，无法买入`);
      return;
    }
    if (side === 'sell' && n > maxSellQty) {
      showToast('无可用持仓，无法卖出');
      return;
    }

    /**
     * ⚠️ **后端接入** —— 真实下单（`POST /trade/orders`）。
     *
     * 后端失败时**回退**到本地模拟下单（保证演示可用）。
     */
    setSubmitting(true);
    try {
      const r = await api.trade.placeOrder({
        code: q.code,
        market: q.mkt,
        side,
        type: isLimit ? 'limit' : 'market',
        price: p,
        qty: n,
      });
      /**
       * ⭐⭐ **2026-11-18** —— 直接写入**后端返回的订单**。
       *
       * ⚠️ `id` / `status` / `createdAt` 都取后端的：
       * - `id` ⇒ 撤单要拿它调 `POST /trade/orders/{id}/cancel`；
       * - `status` ⇒ 涨停单后端返 `reviewing`（等后台审核）
       *   ⇒ 前端显示「待成交」，**不再前端自己假推进**；
       * - `createdAt` ⇒ 「当日订单」按自然日筛选要用它。
       */
      if (r?.id) {
        addOrder({
          id: String(r.id),
          code: r.code ?? q.code,
          name: r.name ?? q.name,
          market: (r.market ?? q.mkt) as 'CN' | 'HK' | 'US',
          side,
          type: isLimit ? 'limit' : 'market',
          price: r.price ?? p,
          qty: r.qty ?? n,
          amount: r.amount ?? p * n,
          status: r.status ?? 'pending',
          /**
           * ⚠️ **2026-11-18** —— 不用 `Date.now()` 兜底
           *（`react-hooks/purity` 规则禁止在 render 路径调不纯函数）。
           *
           * ⇒ 后端没给 `createdAt` 时用 `0` ⇒ 「当日订单」按自然日筛选时
           *    会把它排除（`toMs(0) === 0` ⇒ `ms > 0` 不成立）⇒ 不会被误算进当日。
           */
          createdAt: r.createdAt ?? 0,
        });
      }
      /**
       * ⭐⭐⭐ **2026-12-02 P0 —— 卖出成功后**主动重拉持仓**。
       *
       * ## 症状（用户反馈 2026-12-02）
       *
       * > 「为什么可以卖出了票之后，再持仓分布这里依旧有数据」
       *
       * H5 刷新一下就消失 ⇒ 说明**后端数据是对的**，是前端**没重新拉**。
       *
       * ## 根因
       *
       * 卖出走完 `placeOrder` ⇒ 写订单 ⇒ toast ⇒ `navigation.goBack()`，
       * **中间没有任何一次 `GET /fund/positions`**。
       *
       * 而 `HOLDINGS` 是 `src/data/funds.ts` 里的**静态数组**（原地改写），
       * 只有 `applyRemotePositions()` 才会更新它 ⇒ 不重拉就永远是卖出前那份。
       *
       * ⚠️ **为什么老客户（无法更新 App）也受影响**：
       * 本仓库的修复对老 APK **无效** ⇒ 需要老后端在卖出成交时推
       * `sendUserMessage`（前端会据此自动重拉）。前端这边是**双保险**。
       */
      if (side === 'sell') {
        /**
         * ⚠️ **2026-12-02** —— 卖出后**主动重拉持仓 + 钱包**。
         *
         * - 持仓（`/fund/positions`）⇒ 卖掉的票要立刻消失；
         * - 钱包（`/fund/wallet`）⇒ 卖出后可用资金要立刻增加。
         *
         * ⚠️ **不能 `await`** —— 要先 `goBack()` 让用户看到页面，
         *    拉取在后台跑即可（`then` 里写入 → `bumpFundsVersion()` → 页面重算）。
         *
         * ⚠️ **`applyRemotePositions` 会先 `HOLDINGS.length = 0`**
         *    ⇒ 若在这里 `await`，清空窗口会落在**弹层还开着**的时候
         *    ⇒ `heldQty` 短暂变 0。⇒ 所以**不在这里 await**，
         *    交给底层页面（`OpenScreen`）在聚焦时重拉。
         */
        void api.fund
          .fetchPositions()
          .then((p) => {
            applyRemotePositions(p?.positions ?? [], p?.summary ?? null);
          })
          .catch(() => {
            /* 拉取失败 —— 保留旧持仓，不影响交易结果 */
          });
        void api.fund
          .fetchWallet()
          .then((w) => {
            applyRemoteWallet(w?.wallets ?? [], w?.pnl ?? null);
          })
          .catch(() => {
            /* 拉取失败 —— 钱包保持旧值 */
          });
      }
      /**
       * ⚠️ **2026-11-15 用户需求** ——
       *   「市价下单交易的话，是**立马交易**。
       *    委托交易，挂单之后随机延迟 3~10 秒后自动提交到市价交易的接口，自动完全交易。」
       *
       * ⇒ 市价单：提示**已成交**；
       * ⇒ 委托单：提示**已提交挂单**，稍后自动成交。
       */
      showToast(
        isLimit
          ? `委托已提交`
          : `市价单${side === 'buy' ? '买入' : '卖出'}已成交`,
      );
      navigation.goBack();
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '下单失败，请稍后重试';
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * 快捷仓位（原型 `.ts-q`）—— 用户需求 7：**按可用资金 / 持仓实时推算**。
   *
   *   买入：`数量 = floor(可用资金 × 占比 ÷ 价格 ÷ 每手) × 每手`
   *   卖出：`数量 = floor(持仓 × 占比 ÷ 每手) × 每手`
   *
   * ⚠️ 旧实现是**写死值**（A 股恒为 0、港股恒为 100/200），
   *    导致用户「有 2 万可用资金却算不出数量」⇒ 已改为实时推算。
   */
  const quickQty = (label: string) => {
    const frac = QUICK_FACTION[label] ?? 1;
    if (side === 'buy') {
      const budget = available * frac;
      let n = toLot(budget / (tradePrice || 0), lotSize);
      // 不足 1 手但该份额的钱够买 1 手 → 取 1 手
      if (n === 0 && budget >= tradePrice * lotSize) n = lotSize;
      setQty(String(n));
    } else {
      /**
       * ⚠️ **2026-11-19 修复** —— 卖出快捷仓位**按持仓数量**计算占比。
       *
       * 之前用后端 `availableQty`（T+1 锁定时 = 0）⇒ 1/4 / 1/3 / 1/2 / 全仓
       * 全部算成 **0** ⇒ 按钮点了没反应。
       *
       * 现在：`数量 = floor(持仓 × 占比 ÷ 每手) × 每手`
       *   - 「全仓」⇒ 全部持仓（不足 1 手时按实际股数）
       *   - 不足 1 手 ⇒ 至少给 1 手（前提是确有持仓）
       */
      const base = sellBaseQty;
      if (!(base > 0)) {
        setQty('0');
        return;
      }
      if (frac >= 1) {
        /** 全仓：全部卖出（零股可一次性卖出） */
        setQty(String(base));
        return;
      }
      let n = toLot(base * frac, lotSize);
      /** 不足 1 手 ⇒ 给 1 手 */
      if (n === 0) n = Math.min(base, lotSize);
      setQty(String(n));
    }
  };

  /** 价格步进（原型 `tsStep`） */
  const stepPrice = (delta: number) => {
    if (!isLimit) return;
    const p = livePrice;
    const st = p >= 100 ? 0.1 : p >= 10 ? 0.01 : 0.001;
    const next = Math.max(st, (Number(price) || p) + delta * st);
    setPrice(next.toFixed(normalizeDigits(q?.d, 2)));
  };

  /**
   * 数量步进（原型 `tsQty`）
   *
   * ⚠️ 用户需求 7：步进单位跟随「每手」——
   *    A 股 / 港股 100 股一档，美股 1 股一档；
   *    且不能超过「最大可买入 / 可卖出」。
   *
   * `delta` 表示「几档」（±1），实际步长 = `delta × 每手`。
   */
  const stepQty = (delta: number) => {
    const cap = side === 'buy' ? maxBuyQty : maxSellQty;
    const step = lotSize * Math.abs(delta);
    const cur = Number(qty) || 0;
    const next = Math.min(Math.max(0, cur + (delta > 0 ? step : -step)), cap);
    setQty(String(next));
  };

  /** 点击盘口填价（原型 `tsSetP`） */
  const setPriceFromBook = (v: number) => {
    if (marketOnly) {
      showToast('港股、美股仅支持市价单');
      return;
    }
    if (!isLimit) setOrderType('limit');
    setPrice(v.toFixed(normalizeDigits(q?.d, 2)));
  };
  return (
    <Modal transparent animationType="none" visible onRequestClose={() => navigation.goBack()}>
      <View style={s.mask}>
        {/* 原型 `.mask { opacity: 0 → 1; transition: .25s }` */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: maskOpacity }]}>
          <Pressable style={s.maskFill} onPress={() => navigation.goBack()} />
        </Animated.View>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          /**
           * ⚠️ 用户需求 5：买卖面板**贴紧底部**。
           *   `KeyboardAvoidingView` 必须是 `flex: 1` 且底对齐，
           *   否则弹层会垂直居中（底部留出大片空白）。
           */
          style={s.wrap}
          pointerEvents="box-none"
        >
          {/* 原型 `.sheet { transform: translateY(100%) → 0; transition: transform .28s }` */}
          <Animated.View style={[s.sheetWrap, slide]}>
            <View
              style={[
                s.sheet,
                {
                  backgroundColor: colors.card,
                  /**
                   * ⚠️ 用户需求 5：买卖面板要**贴紧底部** ⇒ 弹层自身不再留底部内边距，
                   *   底部的安全区留白交给「买入 / 卖出」按钮容器处理。
                   *
                   * ⚠️ `maxHeight` **不能**写成百分比：
                   *    百分比会相对父容器（`sheetWrap`）的高度解析，
                   *    而 `sheetWrap` 自身高度又由内容决定 ⇒ 循环依赖，
                   *    导致面板被垂直居中、底部留空。
                   * ⇒ 改用绝对高度上限（视口的 88%）。
                   */
                  paddingBottom: 0,
                  maxHeight: Math.round(SCREEN_H * 0.88),
                },
              ]}
            >
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={s.inner}>
                {/* .ts-top */}
                <View style={s.tsTop}>
                  <View style={s.tsSd}>
                    {(['buy', 'sell'] as const).map((sd) => {
                      const active = sd === side;
                      return (
                        <ScalePressable
                          key={sd}
                          onPress={() => setSide(sd)}
                          scale={0.96}
                          style={[
                            s.tsSdItem,
                            {
                              backgroundColor: active
                                ? sd === 'buy'
                                  ? up
                                  : down
                                : colors.isDark
                                  ? '#18223A'
                                  : '#F1F3F7',
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? '#FFFFFF' : colors.t2,
                              fontSize: 13 * fontScale,
                              fontWeight: '500',
                            }}
                          >
                            {sd === 'buy' ? '买入' : '卖出'}
                          </Text>
                        </ScalePressable>
                      );
                    })}
                  </View>

                  <View style={s.tsTy}>
                    {/**
                     * ⚠️ 用户需求 5：
                     *   - **A 股**：渲染「限价单 / 市价单」两个胶囊（可切换），
                     *     但限价单**也按市价成交**（提交时用实时价）。
                     *   - **港股 / 美股**：**去掉「限价单」按钮**，只渲染「市价单」
                     *     （前端提交限价单后由后端延迟 3~10 秒撮合）。
                     *
                     * `limitEnabled` 来自 `MARKET_RULES[mk].limit`：
                     *   A 股 `true`，港股 / 美股 `false`。
                     */}
                    {(limitEnabled ? (['limit', 'market'] as const) : (['market'] as const)).map((t) => {
                      const enabled = t === 'market' ? true : limitEnabled;
                      const active = t === 'market' ? !isLimit : isLimit;
                      return (
                        <ScalePressable
                          key={t}
                          disabled={!enabled}
                          onPress={() => setOrderType(t)}
                          scale={0.96}
                          accessibilityRole="tab"
                          accessibilityLabel={t === 'limit' ? '限价单' : '市价单'}
                          style={[
                            s.tsTyItem,
                            {
                              backgroundColor: active ? colors.ac : colors.isDark ? '#18223A' : '#F1F3F7',
                              /**
                               * ⚠️ 用户反馈「限价单和市价单无法切换」——
                               *    实测功能是通的（点击后激活态互换、价格框变只读），
                               *    但**视觉反馈太弱**：原型激活态是深灰底白字，
                               *    在白底页面上与未选中的浅灰区分不明显，
                               *    用户以为没切换。
                               * ⇒ 激活态额外加一圈**主题色描边**，强化「已选中」的观感。
                               */
                              borderColor: active ? colors.ac : 'transparent',
                              borderWidth: active ? 1.5 : 0,
                              opacity: enabled ? 1 : 0.4,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? '#FFFFFF' : colors.t2,
                              fontSize: 13 * fontScale,
                              fontWeight: active ? '600' : '500',
                            }}
                          >
                            {t === 'limit' ? '限价单' : '市价单'}
                          </Text>
                        </ScalePressable>
                      );
                    })}
                  </View>
                </View>

                {/* .frow.ts-stk */}
                <ScalePressable
                  onPress={() => setPickerVisible(true)}
                  scale={0.99}
                  translateY={1}
                  style={[s.tsStk, { borderTopColor: colors.line }]}
                >
                  <View style={s.nm}>
                    <Text style={{ color: colors.t1, fontSize: 14 * fontScale, fontWeight: '500' }}>
                      {q ? q.name : '点击选择股票'}{' '}
                      {q ? (
                        <Text style={{ color: colors.t3, fontSize: 11 * fontScale }}>
                          {q.code}
                        </Text>
                      ) : null}
                    </Text>
                    <Text style={{ color: colors.t3, fontSize: 11 * fontScale }}>点击切换股票</Text>
                  </View>
                  {q ? (
                    <View style={s.fr}>
                      <Animated.Text
                        style={{
                          color: live.dir === 'up' ? up : live.dir === 'down' ? down : colors.t3,
                          fontSize: 13 * fontScale,
                          fontWeight: '600',
                          opacity: flash,
                        }}
                      >
                        {fx(livePrice, q.d)}
                      </Animated.Text>
                      <Text
                        style={{
                          color: live.dir === 'up' ? up : live.dir === 'down' ? down : colors.t3,
                          fontSize: 10.5 * fontScale,
                        }}
                      >
                        {fmtPercent(live.pct)}
                      </Text>
                    </View>
                  ) : null}
                </ScalePressable>

                {/* .fi 价格 */}
                <View style={[s.fi, { borderBottomColor: colors.line }]}>
                  <Text style={[s.fiLabel, { color: colors.t1, fontSize: 14.5 * fontScale }]}>价格</Text>
                  <TextInput
                    value={isLimit ? price : ''}
                    onChangeText={setPrice}
                    editable={isLimit}
                    keyboardType="decimal-pad"
                    /**
                     * ⚠️ **2026-11-15 用户需求** —— 「以市价成交 · 参考 xxx」这段文字**删除**。
                     *
                     * ⚠️ 旧实现的 placeholder 是**恒定**的（不分限价 / 市价）：
                     *   - 限价单：价格框里若被清空，就冒出「以市价成交 · 参考 -」
                     *     ⇒ **限价单却提示以市价成交，语义自相矛盾**，会误导用户下错单；
                     *   - 市价单：价格框不可编辑，placeholder 又在提示「参考价」，
                     *     而**参考价就在上方行情栏里已经显示了**（`fx(livePrice, q.d)`），
                     *     属于重复信息。
                     *
                     * ⇒ 现在：**placeholder 恒为空**，两种单型都不再出现这段文字。
                     */
                    placeholder=""
                    placeholderTextColor={colors.t3}
                    style={[
                      s.fiInput,
                      { color: colors.t1, fontSize: 14.5 * fontScale },
                    ]}
                  />
                  {isLimit ? (
                    <View style={s.tsStep}>
                      <ScalePressable
                        onPress={() => stepPrice(-1)}
                        scale={0.92}
                        style={[s.stepBtn, { backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7' }]}
                      >
                        <Text style={{ color: colors.t2, fontSize: 16 * fontScale }}>−</Text>
                      </ScalePressable>
                      <ScalePressable
                        onPress={() => stepPrice(1)}
                        scale={0.92}
                        style={[s.stepBtn, { backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7' }]}
                      >
                        <Text style={{ color: colors.t2, fontSize: 16 * fontScale }}>+</Text>
                      </ScalePressable>
                    </View>
                  ) : null}
                </View>

                {/* .fi 数量 */}
                <View style={[s.fi, { borderBottomColor: colors.line }]}>
                  <Text style={[s.fiLabel, { color: colors.t1, fontSize: 14.5 * fontScale }]}>数量</Text>
                  <TextInput
                    value={qty}
                    onChangeText={setQty}
                    keyboardType="number-pad"
                    style={[
                      s.fiInput,
                      { color: colors.t1, fontSize: 14.5 * fontScale },
                    ]}
                  />
                  <View style={s.tsStep}>
                    <ScalePressable
                      onPress={() => stepQty(-1)}
                      scale={0.92}
                      style={[s.stepBtn, { backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7' }]}
                    >
                      <Text style={{ color: colors.t2, fontSize: 16 * fontScale }}>−</Text>
                    </ScalePressable>
                    <ScalePressable
                      onPress={() => stepQty(1)}
                      scale={0.92}
                      style={[s.stepBtn, { backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7' }]}
                    >
                      <Text style={{ color: colors.t2, fontSize: 16 * fontScale }}>+</Text>
                    </ScalePressable>
                  </View>
                </View>

                {/* .opts.ts-q */}
                <View style={s.tsQ}>
                  {['1/4', '1/3', '1/2', '全仓'].map((r) => (
                    <ScalePressable
                      key={r}
                      onPress={() => quickQty(r)}
                      scale={0.96}
                      style={[
                        s.chip,
                        { backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7' },
                      ]}
                    >
                      <Text style={{ color: colors.t1, fontSize: 12.5 * fontScale }}>{r}</Text>
                    </ScalePressable>
                  ))}
                </View>

                {/* .kvr */}
                <View style={s.kvWrap}>
                  <View style={s.kvr}>
                    {/**
                     * 原型 `components.css` L226-227（`.kvr`）：
                     *   `<div class="kvr"><b>最大可买入</b><span class="num">0 股（CNY 可用 20,000.00）</span></div>`
                     * `.kvr>b` 弱色 `#98A1B2`、值右对齐。
                     *
                     * ⚠️ 用户需求 7：数值改为**按可用资金 / 持仓实时推算**
                     *   （旧实现写死 `0 股`，用户有 2 万却看不到正确数量）。
                     */}
                    <Text style={{ color: '#98A1B2', fontSize: 12.5 * fontScale }}>
                      最大可{side === 'buy' ? '买入' : '卖出'}
                    </Text>
                    <Text style={{ color: colors.t1, fontSize: 12.5 * fontScale, textAlign: 'right' }}>
                      {side === 'buy'
                        ? `${maxBuyQty.toLocaleString('en-US')} 股（${ccy} 可用 ${fmtMoney(available)}）`
                        : `${maxSellQty.toLocaleString('en-US')} 股（持仓）`}
                    </Text>
                  </View>
                  {/**
                   * ⚠️ **2026-11-25** —— 买入时提示 **在途资金**。
                   *
                   * ## 为什么
                   *
                   * 「可买资金」= `available + 在途`（卖出资金当天可继续买票），
                   *   而「可取资金」（提现）**不含**在途。
                   *
                   * ⇒ 用户看到「可用 30,000」时，若不知道其中有多少是当天刚卖出、
                   *   交收后才能提现的钱，会误以为能全额提现 ⇒ 提现被拒 ⇒ 困惑。
                   *
                   * ⇒ 这里明确标出在途金额 + 交收时间。
                   */}
                  {side === 'buy' && pendingSettle > 0 && (
                    <View style={s.kvr}>
                      <Text style={{ color: '#98A1B2', fontSize: 12.5 * fontScale }}>在途交收</Text>
                      <Text style={{ color: colors.t1, fontSize: 12.5 * fontScale, textAlign: 'right' }}>
                        {fmtMoney(pendingSettle)} {ccy}
                        {settleAt ? ` · ${new Date(settleAt).toLocaleDateString('zh-CN')} 可提现` : ''}
                      </Text>
                    </View>
                  )}
                  {/**
                   * ⚠️ **2026-11-19** —— 卖出时提示 **T+1 锁定**。
                   *
                   * 快捷仓位改成「按持仓算」后，页面上显示 1000 股，
                   * 但这 1000 股此刻**全部处于 T+1 锁定**（后端 `availableQty=0`）
                   * ⇒ 不提示的话用户会以为「能卖却卖不掉」。
                   */}
                  {side === 'sell' && lockedQty > 0 && (
                    <View style={s.kvr}>
                      <Text style={{ color: '#98A1B2', fontSize: 12.5 * fontScale }}>T+1 锁定</Text>
                      <Text style={{ color: colors.t1, fontSize: 12.5 * fontScale, textAlign: 'right' }}>
                        {lockedQty.toLocaleString('en-US')} 股
                        {unlockDate ? ` · ${unlockDate} 解锁` : ''}
                      </Text>
                    </View>
                  )}
                  <View style={s.kvr}>
                    <Text style={{ color: colors.t3, fontSize: 12.5 * fontScale }}>预估金额</Text>
                    <Text style={{ color: colors.t1, fontSize: 12.5 * fontScale, textAlign: 'right' }}>
                      {amount > 0 ? `${fmtMoney(amount)} ${ccy}` : '--'}
                    </Text>
                  </View>
                </View>

                {/* .ob.num.ts-ob */}
                {/**
                 * ⚠️ **2026-11-25 修复崩溃** —— 必须等 `q`（行情）就绪再渲染盘口。
                 *
                 * ## 现象
                 * 直接用深链 `?route=Trade&code=600036` 打开交易页 ⇒ **整页崩溃**：
                 * ```
                 * 页面加载失败 | Cannot read properties of undefined (reading 'd')
                 * ```
                 *
                 * ## 根因
                 * 盘口区用 `q!.d` 取小数位数，而 `q = findQuote(code)` 在
                 * **行情到达前是 `undefined`**（后端行情是异步补拉的，
                 * 见上面 `useEffect` 里 `api.market.fetchQuotes(undefined, [code])`）。
                 * ⇒ 首帧 `book.length > 0` 已成立、但 `q` 还是 `undefined`
                 * ⇒ `q!.d` 直接抛 `TypeError` ⇒ 整个 ErrorBoundary 接管。
                 *
                 * ## 修复
                 * 盘口整体加 `q` 守卫 ⇒ 行情未到就不渲染盘口（不崩）。
                 */}
                {book.length > 0 && q && (
                  <View
                    style={[
                      s.tsOb,
                      { backgroundColor: colors.isDark ? '#121B30' : '#F7F8FA' },
                    ]}
                  >
                    {/**
                     * ⚠️ 原型结构（`样式/components.css`）：
                     * ```
                     * .ts-ob{ grid-template-columns:1fr 1fr; gap:0 14px }
                     * ```
                     * DOM 顺序为 买1, 卖1, 买2, 卖2 …（网格按行填充），
                     * 视觉上 = **左列买盘 5 档 / 右列卖盘 5 档**。
                     *
                     * ⚠️ RN 没有 CSS Grid；用 `flexDirection:'row' + flexWrap:'wrap'`
                     *    + 百分比宽度模拟，实测在 RNW 下 **wrap 不生效**
                     *    （10 格全部纵向排列，left 全为 32）。
                     * ⇒ 改为**显式两列**：`tsObRow` 内放两个 `tsObCol`（各 flex:1，
                     *    columnGap 14px），每列纵向排 5 格 —— 与原型 1fr 1fr 完全等价。
                     *
                     * ⚠️⚠️ **2026-11-29 修复（P0）—— 单边盘口不能按奇偶索引分列**。
                     *
                     * 旧写法 `book.filter((_, i) => i % 2 === col)` 假设
                     * 「买1,卖1,买2,卖2…」**严格交替**。
                     * ⇒ 一旦**单边**（后端 2026-11-28 修复后**故意**返回单边），
                     *   过滤结果就会**整列错位**（买2 跑到卖盘列）。
                     *
                     * ⇒ 现在**按 `dir` 直接分列**：左列全买盘、右列全卖盘，
                     *   单边时另一边留空（不崩、不错位）。
                     */}
                    <View style={s.tsObRow}>
                      {(['bid', 'ask'] as const).map((dir) => (
                        <View key={dir} style={s.tsObCol}>
                          {book
                            .filter((b) => b.dir === dir)
                            .map((b) => (
                              <FadePressable
                                key={b.label}
                                onPress={() => setPriceFromBook(b.price)}
                                style={s.obCell}
                              >
                                {/**
                                 * ⚠️ 原型 `.ob div{ display:flex; justify-content:space-between }`，
                                 *    其内是三个 `<span>`（买1 / 价格 / 60k）。
                                 *
                                 * ⚠️ RNW 的坑：多个 `<Text>` 直接放在同一个 View 里时，
                                 *    会被**合并成单个匿名文本节点**（实测 fl:1 1 0%、w=150、h=57），
                                 *    导致「档位 / 价格 / 量」三段文字挤在一起、互相重叠。
                                 * ⇒ 必须用一层 **View** 包住，让 3 个 Text 成为
                                 *    独立的 flex item，space-between 才会生效。
                                 */}
                                <View style={s.obRow}>
                                  <Text
                                    style={[
                                      s.obLabel,
                                      { color: b.dir === 'bid' ? up : down, fontSize: 12.5 * fontScale },
                                    ]}
                                  >
                                    {b.label}
                                  </Text>
                                  <Text
                                    style={[
                                      s.obPrice,
                                      { color: b.dir === 'bid' ? up : down, fontSize: 12.5 * fontScale },
                                    ]}
                                  >
                                    {fx(b.price, q.d)}
                                  </Text>
                                  <Text
                                    style={[
                                      s.obVol,
                                      { color: b.dir === 'bid' ? up : down, fontSize: 12.5 * fontScale },
                                    ]}
                                  >
                                    {b.vol}k
                                  </Text>
                                </View>
                              </FadePressable>
                            ))}
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            </ScrollView>

            {/**
             * ⚠️ 用户需求 5：买卖按钮**贴紧底部**
             *   —— 从滚动区移出，固定在弹层底部，
             *      底部安全区（`insets.bottom`）作为按钮容器的 padding。
             */}
            <View
              style={[
                s.dock,
                { paddingBottom: insets.bottom + 12, backgroundColor: colors.card },
              ]}
            >
              <ScalePressable
                onPress={submit}
                disabled={submitting}
                scale={0.97}
                duration={120}
                style={[s.pbtn, { backgroundColor: sideColor, opacity: submitting ? 0.6 : 1 }]}
              >
                <Text style={s.pbtnText}>
                  {submitting
                    ? '提交中…'
                    : `${side === 'buy' ? '买入' : '卖出'} ${q ? q.name : ''}`}
                </Text>
              </ScalePressable>
            </View>
          </View>
          </Animated.View>
        </KeyboardAvoidingView>

        {/* ⭐ 2026-11-15：Toast 渲染在 Modal 内部 ——
            1) Android Dialog / iOS presented VC 是独立窗口 ⇒ Modal 外的 Toast 会被遮住；
            2) RN 里后渲染的兄弟节点在上层 ⇒ 放最后才能盖住遮罩和买卖面板。
            ⚠️ 放在「选择股票弹层」**之前** —— 嵌套 Modal 打开时，
               由嵌套 Modal 内的 ToastHost 接管（栈顶独占），避免重影。 */}
        <ToastHost modal />

        {/* 选择股票弹层 */}
        <Modal
          visible={pickerVisible}
          transparent
          animationType="none"
          onRequestClose={() => setPickerVisible(false)}
        >
          <View style={s.mask}>
            <Pressable style={s.maskFill} onPress={() => setPickerVisible(false)} />
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={[s.wrap, { maxHeight: '92%' }]}
            >
              <StockPickerSheet
                visible
                onClose={() => setPickerVisible(false)}
                selected={code}
                bottomInset={insets.bottom}
                onSelect={(c) => {
                  const picked = ALL_QUOTES[c];
                  setMk(picked.mkt);
                  setCode(c);
                  setPrice(String(picked.p));
                  if (!MARKET_RULES[picked.mkt]?.limit) setOrderType('market');
                }}
              />
            </KeyboardAvoidingView>

            {/* ⭐ 2026-11-15：嵌套 Modal 的 ToastHost 在**最后** ⇒ 层级最高 */}
            <ToastHost modal />
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  mask: { flex: 1, justifyContent: 'flex-end' },
  maskFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  /**
   * ⚠️ 用户需求 5：买卖面板**贴紧底部**。
   *
   * ⚠️ RNW 的 `flex: 1` 简写会被编译成 `flex: 0 0 auto`
   *    （实测 `getComputedStyle` 得到 `flex: 0 0 auto`），
   *    导致容器高度塌陷、弹层被垂直居中 ⇒ 这里显式写三个 flex 属性。
   */
  wrap: {
    width: '100%',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  /**
   * 弹层容器 —— 用户需求 5：买卖面板**贴紧底部**。
   *   父容器 `s.wrap` 是 `flex:1 + justifyContent:'flex-end'`，
   *   这里只需 `width:'100%'` 即可被压到屏幕底边。
   */
  sheetWrap: { width: '100%' },
  inner: { paddingBottom: 4 },

  /* .ts-top */
  tsTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  tsSd: { flexDirection: 'row', gap: 6 },
  tsSdItem: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
  },
  tsTy: { flexDirection: 'row', gap: 6 },
  tsTyItem: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },

  /* .frow.ts-stk */
  /**
   * 原型 `components.css` L889：`.ts-stk{ padding:10px 0!important; border-top:0!important }`
   * —— **无上边框**。
   */
  tsStk: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  nm: { flex: 1, minWidth: 0 },
  fr: { alignItems: 'flex-end' },

  /* .fi */
  fi: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    gap: 10,
    borderBottomWidth: 1,
  },
  fiLabel: { width: 56 },
  fiInput: { flex: 1, padding: 0, outlineWidth: 0 },
  tsStep: { flexDirection: 'row', gap: 6 },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* .opts.ts-q */
  tsQ: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    marginBottom: 4,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 15,
  },

  /* .kvr */
  kvWrap: { marginTop: 4 },
  kvr: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 7,
  },

  /**
   * `.ob.num.ts-ob`
   *
   * 原型 `样式/components.css`：
   * ```
   * .ts-ob{ margin:12px 0 0; padding:10px 12px; border-radius:12px;
   *         background:#F7F8FA; grid-template-columns:1fr 1fr;
   *         gap:0 14px; font-size:12.5px }
   * .ts-ob div{ cursor:pointer; padding:3px 0 }
   * ```
   */
  tsOb: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  /** 两列容器（等价原型的 `grid-template-columns:1fr 1fr`） */
  tsObRow: {
    flexDirection: 'row',
    columnGap: 14,
  },
  /** 单列（flex:1 ⇒ 等价原型的 `1fr`） */
  tsObCol: {
    flex: 1,
  },
  /** 单格：纵向 5 格，padding 3px 0（原型 `.ts-ob div`） */
  obCell: {
    paddingVertical: 3,
  },
  /**
   * 格内横向排列 —— 原型 `.ob div{ display:flex; justify-content:space-between }`
   *
   * ⚠️ 必须有一层 View 承载，否则 RNW 会把多个 `<Text>` 合并成
   *    单个匿名文本节点，导致三段文字重叠。
   */
  obRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  obLabel: { fontWeight: '400' },
  obPrice: { fontWeight: '400', fontVariant: ['tabular-nums'] },
  obVol: { fontWeight: '400', fontVariant: ['tabular-nums'] },

  /* .pbtn */
  pbtn: {
    marginTop: 14,
    width: '100%',
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pbtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '500' },

  /** 贴紧底部的按钮容器（用户需求 5） */
  dock: { paddingTop: 4 },
});
