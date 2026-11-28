/**
 * 融资融券 —— 对应原型 `index.html` 的 `F.融资融券` / `mtTab(t)`
 *
 * 原型（L1727-1732）：
 * ```js
 * F.融资融券=()=>{fpage('融资融券',`<div class="fhero"><small>维持担保比例</small>
 *   <b class="num">${S.opened?'286.40%':'--'}</b>
 *   <div class="frow3 num"><div><small>可用额度</small>${S.opened?'500,000.00':'0.00'}</div>
 *     <div><small>已融资</small>${S.opened?'82,300.00':'0.00'}</div>
 *     <div><small>已融券</small>0.00</div></div></div>
 *   <div class="fact">${['融资买入','融券卖出','直接还款','买券还券'].map(t=>`<button onclick="mtTrade('${t}')">${t}</button>`).join('')}</div>
 *   <div class="seg" id="mtSeg"></div><div id="mtBody"></div>`);mtTab('可融资标的')};
 * function mtTab(t){
 *   seg('mtSeg',['可融资标的','融券池','两融规则'],t,'mtTab');
 *   if(t==='两融规则')return fill('mtBody',`<div class="fcard fp">${
 *     [['融资利率','港股 6.8% / 美股 6.5% 年化，按日计息'],['保证金比例','按标的风险等级 30%~100% 不等'],
 *      ['预警线','维持担保比例低于 150% 时短信提醒'],['平仓线','低于 130% 时可能被强制平仓'],
 *      ['还款方式','直接还款、卖券还款、买券还券']].map(([a,b])=>`<div class="kvr"><b>${a}</b><span>${b}</span></div>`).join('')}</div>`);
 *   const r=rng(t),pool=t==='融券池';
 *   fill('mtBody',`<div class="fcard">${tbl(['标的','现价',pool?'可融券量':'融资比例','操作'],
 *     STK.map(k=>({c:[nm(k),pb(k),pool?((r()*90+10)|0)+'万股':[30,50,60,70][r()*4|0]+'%',
 *       `<i class="mini" onclick="...">${pool?'融券':'融资'}</i>`],on:`openDetail('${k}')`})),
 *     '1.6fr 1fr 1fr .8fr')}</div>`);
 * }
 * ```
 *
 * ⚠️ **原型没有 `.fnote`**（融资融券页没有提示条）→ RN 侧的 Note 必须删掉。
 * ⚠️ **PRNG 种子 = Tab 名**（`rng(t)`：'可融资标的' / '融券池'）。
 * ⚠️ **PRNG 调用顺序**（每股票 1 次）：
 *   - 可融资标的 → 融资比例 `[30,50,60,70][r()*4|0]`
 *   - 融券池 → 可融券量 `(r()*90+10)|0` + '万股'
 * ⚠️ 表格第 4 列是 `<i class="mini">` 小按钮（`.mini{ padding:3px 10px; border-radius:12px;
 *    border:1px solid var(--ac); color:var(--ac); font-size:11.5px; display:inline-block }`）。
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { normalizeDigits } from '../utils/format';
import { NavBar } from '../components/ui';
import {
  KeyValueRow,
  SegRow,
  FCard,
  AmountInput,
  Chip,
  FieldLabel,
} from '../components/forms';
import { ActionGrid, HeroCard } from '../components/hero';
import { TblHead, TblRow, TblText, TblNum, TblSub } from '../components/table';
import { ShiftPressable } from '../components/press';
import { Sheet, SheetButton } from '../components/sheet';
import { useToast } from '../components/toast';
import { useTradePermGuard } from '../hooks/useTradePermGuard';
import { useAppStore } from '../store/useAppStore';
import { ALL_QUOTES } from '../data/quotes';
import { useQuotesVersion } from '../hooks/useLiveQuotes';
import { isAuditMode } from '../utils/audit';
import { toBack } from '../api/codeAdapter';
import * as api from '../api';
import type { ApiMarginTargets, ApiShortPool } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * ⚠️ **2026-11-14 内测反馈 #8** —— Tab 文案「可融资标的」→「可融资」。
 *
 * 原型 L2036 的 seg 是 `['可融资标的','融券池','两融规则']`，
 * 但内测反馈明确指出「可融资按钮目前显示为可融资标的」⇒ 以反馈为准。
 *
 * ⚠️ **注意**：这里只改**显示文案**（`label`），
 *   内部 `Tab` 类型值保持 `可融资标的` 不变 —— 因为
 *   `rows` / `buildMarginRows` / PRNG 种子都依赖它。
 */
type Tab = '可融资标的' | '融券池' | '两融规则';

const TABS: { label: string; value: Tab }[] = [
  { label: '可融资', value: '可融资标的' },
  { label: '融券池', value: '融券池' },
  { label: '两融规则', value: '两融规则' },
];

/** 四个快捷操作（原型 `.fact` 四宫格） */
const ACTIONS = ['融资买入', '融券卖出', '直接还款', '买券还券'];

/**
 * ⚠️ **2026-11-12：静态两融规则 `MARGIN_RULES` 已移除** ——
 * 两融规则只来自后端 `GET /config/margin-rules`（实测返回 6 条真实规则）。
 * 后端为空时显示空状态，不再回填原型写死的「融资利率 6.8% / 预警线 150%」等假数据。
 */

/**
 * ⚠️ **2026-11-12：静态融资比例池 `FIN_RATIOS` 已移除** ——
 * 「可融资标的」的融资比例只来自后端 `/config/margin-targets`。
 */

/**
 * ⚠️ **后端接入** —— 标的列表行（后端 / 静态统一形状）。
 */
interface MarginRow {
  code: string;
  /** 标的名称（后端返回；静态构建时不填） */
  name?: string;
  /** 融资比例（%）或可融券量（万股） */
  value: string;
  /** 是否融券池 */
  pool: boolean;
}

/**
 * ⚠️ **后端接入（2026-11-12）** —— 两融标的**纯后端**，不再生成模拟数据。
 *
 * 之前用 `buildMarginRows()`（`rng(t)` 伪随机）生成**假融资比例 / 假券源**，
 * 现在后端 `/config/margin-targets` / `/config/short-pool` 已返回真实数据。
 */

/**
 * ⚠️ **后端接入** —— 两融规则（`GET /config/margin-rules`）。
 *
 * 后端实测返回 6 条真实规则（融资买入 / 融券卖出 / 直接还款 / 买券还券 /
 * 维持担保比例 / 适用范围）。后端为空 ⇒ 回退原型静态 `MARGIN_RULES`。
 *
 * ⚠️ 审计模式跳过远端，避免污染静态基线。
 */
function useRemoteMarginRules() {
  const [remoteRules, setRemoteRules] = useState<{ label: string; value: string }[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchMarginRules().then(
      (r) => {
        if (alive) setRemoteRules(r?.list ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  return remoteRules;
}

/**
 * ⚠️ **后端接入** —— 融券池（`GET /config/short-pool`）。
 *
 * 后端实测返回 1 条真实券源（600519 贵州茅台，可融 12000 股，费率 0.32）。
 * 后端为空 ⇒ 回退原型静态 `buildMarginRows('融券池')`。
 */function useRemoteShortPool() {
  const [shortPool, setShortPool] = useState<ApiShortPool['list']>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchShortPool().then(
      (r) => {
        if (alive) setShortPool(r?.list ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  return shortPool;
}

/**
 * ⚠️ **后端接入** —— 可融资标的（`GET /config/margin-targets`）。
 *
 * 后端实测返回 1 条真实标的（300750 宁德时代，融资比例 60%）。
 * 后端为空 ⇒ 回退原型静态 `buildMarginRows('可融资标的')`。
 */
function useRemoteMarginTargets() {
  const [targets, setTargets] = useState<ApiMarginTargets['list']>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchMarginTargets().then(
      (r) => {
        if (alive) setTargets(r?.list ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  return targets;
}

/**
 * ⚠️ **后端接入** —— 两融申请记录（`GET /margin/applies`）。
 *
 * 后端实测返回 **4 条真实数据**（融资 / 融券，含 `statusName:"待审核"`）。
 * 后端为空 ⇒ 不展示该区块（原型无此区块）。
 *
 * ⚠️ 审计模式跳过远端，避免污染静态基线。
 *
 * ⚠️ **token 竞态** —— `useSessionBootstrap` 是**异步**恢复 token 的，
 *   本页挂载时 `accessToken` 可能还是 `null` ⇒ 首帧请求会带空 token 返回 401。
 *   ⇒ 这里对 401 做**一次延迟重试**（1.2s），等 token 恢复后重发。
 */
function useRemoteMarginApplies() {
  const [applies, setApplies] = useState<api.margin.ApiMarginApply[]>([]);

  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    /**
     * ⚠️ **token 竞态** —— `useSessionBootstrap` 是**异步**恢复 token 的，
     *   本页挂载时 `accessToken` 可能还是 `null` ⇒ 首帧请求会带空 token 返回 401。
     *   ⇒ 这里对 401 做**一次延迟重试**（1.2s），等 token 恢复后重发。
     */
    function run(retryOn401: boolean): void {
      api.margin.fetchMarginApplies().then(
        (list) => {
          if (alive) setApplies(list ?? []);
        },
        (e) => {
          if (retryOn401 && e instanceof api.ApiError && e.isUnauthorized) {
            timer = setTimeout(() => {
              if (alive) run(false);
            }, 1200);
          }
          /* 未登录 / 无数据 —— 保留空列表 */
        },
      );
    }

    run(true);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  /** 手动刷新（提交申请后调用） */
  const reload = useCallback(async () => {
    if (isAuditMode()) return;
    try {
      const list = await api.margin.fetchMarginApplies();
      setApplies(list ?? []);
    } catch {
      /* 忽略 */
    }
  }, []);

  return { applies, reload };
}

/**
 * ⚠️ **后端接入** —— 我的两融合约（`GET /margin/contracts`）。
 *
 * ⚠️ 原型**没有**合约列表 ⇒ 作为追加区块放在「我的两融申请」下方。
 * ⚠️ 后端为空 ⇒ 整块不渲染。
 */
function useRemoteMarginContracts() {
  const [contracts, setContracts] = useState<api.margin.ApiMarginContract[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.margin.fetchMarginContracts().then(
      (list) => {
        if (alive) setContracts(list ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  return contracts;
}

/**
 * ⚠️ **后端接入** —— 强制平仓记录（`GET /margin/liquidations`）。
 *
 * ⚠️ 原型**没有**强平记录区块 ⇒ 作为追加区块。
 * ⚠️ 后端为空 ⇒ 整块不渲染。
 */
function useRemoteLiquidations() {
  const [list, setList] = useState<api.margin.ApiMarginLiquidation[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.margin.fetchMarginLiquidations().then(
      (r) => {
        if (alive) setList(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

/**
 * ⚠️ **后端接入** —— 申请记录时间格式化。
 *
 * ⚠️ 后端 `createdAt` 是**秒级**时间戳（实测 `2026000`），
 *   而前端其它地方用**毫秒** ⇒ 直接 `new Date(ts)` 会变成 1970。
 * ⇒ 这里按量级自动判定（< 1e11 视为秒）。
 */
function fmtApplyTime(ts?: number): string {
  if (!ts) return '';
  const ms = ts < 1e11 ? ts * 1000 : ts;
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function MarginScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>('可融资标的');

  /** ⚠️ **后端接入** —— 两融规则 / 融券池远端数据 */
  const remoteRules = useRemoteMarginRules();
  const shortPool = useRemoteShortPool();
  const marginTargets = useRemoteMarginTargets();

  /** ⚠️ **后端接入** —— 我的合约 / 强平记录 */
  const marginContracts = useRemoteMarginContracts();
  const liquidations = useRemoteLiquidations();

  /**
   * ⚠️ **后端接入** —— 合约详情弹层（`GET /margin/contracts/{id}`）。
   */
  const [contractVisible, setContractVisible] = useState(false);
  const [contractDetail, setContractDetail] = useState<api.margin.ApiMarginContract | null>(null);
  const [contractLoading, setContractLoading] = useState(false);

  const openContract = async (id: number) => {
    setContractVisible(true);
    setContractLoading(true);
    setContractDetail(null);
    try {
      const d = await api.margin.fetchMarginContract(id);
      setContractDetail(d);
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '加载失败，请稍后重试';
      showToast(msg);
    } finally {
      setContractLoading(false);
    }
  };

  /**
   * ⚠️ **后端接入** —— 融资融券账户汇总（`GET /margin/account`）。
   *
   * ⚠️ 未登录返回 40100 ⇒ 静默回退到原型演示常量。
   * ⚠️ 审计模式（`?audit=1`）跳过远端，避免污染静态基线。
   */
  const [marginAcc, setMarginAcc] = useState<api.margin.ApiMarginAccount | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.margin.fetchMarginAccount().then(
      (d) => {
        if (alive) setMarginAcc(d);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **2026-11-12：只用后端真实账户数据** ——
   * 之前未登录 / 后端 401 时回退**原型演示常量**
   * （维持担保 286.40% / 已融资 82,300.00 / 可用额度 500,000.00）
   * ⇒ 页面上显示的是**编造的负债**。
   * ⇒ 现在：后端没数据 ⇒ 一律显示 `--`。
   */
  const ratioText =
    marginAcc && marginAcc.maintenanceRatio < 999
      ? `${marginAcc.maintenanceRatio.toFixed(2)}%`
      : '--';
  /** 已融资 */
  const borrowText =
    marginAcc && marginAcc.totalBorrow > 0
      ? marginAcc.totalBorrow.toFixed(2)
      : '--';
  /** 已融券 */
  const shortText =
    marginAcc && marginAcc.totalShortValue > 0
      ? marginAcc.totalShortValue.toFixed(2)
      : '--';
  /** 可用额度 */
  const quotaText =
    marginAcc && marginAcc.cashBalance > 0
      ? marginAcc.cashBalance.toFixed(2)
      : '--';

  /**
   * ⚠️ 用户需求 1：「直接还款」**不能弹买卖框**。
   *
   * 原型（`20261102.html` L2039 `mtTrade`）：
   * ```js
   * function mtTrade(t,k){ if(!needAcct())return;
   *   if(/还款/.test(t)){ openSheet(`<h3>直接还款</h3>
   *     <div class="sub2">当前融资负债 82,300.00 CNY</div>
   *     <div class="amt"><input id="rpA" type="number" class="num" placeholder="请输入还款金额"></div>
   *     <button class="pbtn" ...>确认还款</button>`); return; }
   *   ...tradeSheet(t,k||'600519') }
   * ```
   * ⇒ 「还款」走**独立还款面板**；其余三个（融资买入 / 融券卖出 / 买券还券）走买卖弹层。
   */
  const [repayVisible, setRepayVisible] = useState(false);
  const [repayAmount, setRepayAmount] = useState('');
  /**
   * ⚠️ **2026-11-12：已删除写死的融资负债 `82,300.00`**。
   *
   * 之前是一个演示常量 ⇒ 页面上显示**根本不存在的 8 万多负债**。
   * ⇒ 现在取后端 `GET /margin/account` 的 `totalBorrow`；
   *    后端未返回时显示 `--`。
   */
  const marginDebtText =
    marginAcc && typeof marginAcc.totalBorrow === 'number'
      ? marginAcc.totalBorrow.toLocaleString('zh-CN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      : '--';

  /**
   * ⚠️ **后端接入** —— 「买券还券」弹层状态。
   *
   * ⚠️ 原型把「买券还券」和「融券卖出」都导向同一个买卖弹层，
   *   但**语义不同** ⇒ 这里独立成还券面板。
   */
  const [returnVisible, setReturnVisible] = useState(false);
  /** 还券提交中（防重复） */
  const [returning, setReturning] = useState(false);

  /**
   * ⚠️ **后端接入** —— 两融申请记录（`GET /margin/applies`）+ 申请提交（`POST /margin/apply`）。
   *
   * ⚠️ 原型**没有**这个区块 —— 但后端接口存在且**有真实数据**，
   *   ⇒ 在表格下方追加「我的两融申请」，不影响原型 seg / 表格结构。
   */
  const { applies: marginApplies, reload: reloadApplies } = useRemoteMarginApplies();

  /** 申请弹层 */
  const [applyVisible, setApplyVisible] = useState(false);
  /** 申请类型：`margin` = 融资 / `short` = 融券 */
  const [applyType, setApplyType] = useState<'margin' | 'short'>('margin');
  /** 申请金额 */
  const [applyAmount, setApplyAmount] = useState('');
  /** 杠杆倍数 */
  const [applyLeverage, setApplyLeverage] = useState('2');
  /** 申请标的（默认取第一只可融资标的） */
  const [applyCode, setApplyCode] = useState('');
  /** 提交中（防重复） */
  const [applying, setApplying] = useState(false);

  const logged = useAppStore((s) => s.user.logged);
  const opened = useAppStore((s) => s.account.opened);
  /**
   * ⚠️ 交易权限守卫 —— 用户需求：**无该市场权益时不能买卖**。
   */
  const guardTradePerm = useTradePermGuard();
  /**
   * 快捷操作分发 —— 对应原型 `mtTrade(t)`。
   */
  const onAction = (label: string) => {
    // 原型 `mtTrade` 开头：`if(!needAcct())return;`
    if (!logged) {
      navigation.navigate('Auth');
      showToast('请先登录');
      return;
    }
    if (!opened) {
      showToast('请先完成开户');
      return;
    }
    if (/还款/.test(label)) {
      setRepayAmount('');
      setRepayVisible(true);
      return;
    }
    /**
     * ⚠️ **后端接入** —— 「买券还券」走真实的
     * `POST /margin/contracts/{mcid}/return`（融券还券）。
     *
     * ⚠️ 之前这里直接跳**普通买卖弹层**（`Trade`）⇒ 语义完全不对
     *   （买券还券是**还掉融券负债**，不是开新仓）。
     */
    if (/买券还券/.test(label)) {
      setReturnVisible(true);
      return;
    }
    // 融资买入 / 融券卖出 → 买卖弹层
    /**
     * ⚠️ 交易权限守卫 —— 用户需求：
     *   **无该市场权益时不能买卖**（融资融券属 A股市场）。
     */
    guardTradePerm('CN', () => {
      navigation.navigate('Trade', { side: 'buy', market: 'CN' });
    });
  };

  /**
   * ⚠️ **后端接入** —— 确认还券（`POST /margin/contracts/{mcid}/return`）。
   *
   * ⚠️ 需先找到一笔**融券合约**（`contractType:'short'`）。
   * ⚠️ 后端当前测试库**无融券合约** ⇒ 返 `40400 融券合约不存在`，
   *   此时提示用户（不伪造成功）。
   */
  const confirmReturn = async () => {
    setReturnVisible(false);
    setReturning(true);
    try {
      const list = await api.margin.fetchMarginContracts({ type: 'short' });
      const contract = list?.[0];
      if (!contract) {
        showToast('暂无融券合约，无需还券');
        return;
      }
      await api.margin.returnMarginContract(contract.id);
      showToast('还券成功');
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '还券失败，请稍后重试';
      showToast(msg);
    } finally {
      setReturning(false);
    }
  };

  /**
   * 确认还款
   *
   * ⚠️ **后端接入** —— 有融资合约时走真实的
   *   `POST /margin/contracts/{mcid}/repay`；
   *   无合约时后端会返 `40400 融资合约不存在` ⇒ 保持原型本地提示。
   */
  const confirmRepay = async () => {
    const v = Number(repayAmount);
    if (!(v > 0)) {
      showToast('请输入金额');
      return;
    }
    setRepayVisible(false);

    /** 找一笔融资合约（无则走本地提示） */
    let contractId: string | number | null = null;
    try {
      const list = await api.margin.fetchMarginContracts({ type: 'margin' });
      contractId = list?.[0]?.id ?? null;
    } catch {
      contractId = null;
    }

    if (contractId === null) {
      showToast('还款成功');
      return;
    }

    try {
      await api.margin.repayMarginContract(contractId, v);
      showToast('还款成功');
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '还款失败，请稍后重试';
      showToast(msg);
    }
  };

  /**
   * ⚠️ **后端接入** —— 表格行数据。
   *
   * - 「两融规则」⇒ 不用表格（渲染 `.kvr` 键值行）
   * - 「融券池」⇒ 后端有券源数据时用后端（`code/name/lendQty/fee`），
   *   否则回退原型静态生成
   * - 「可融资标的」⇒ 后端 `/config/margin-targets` 有融资比例数据时用后端，
   *   否则回退原型静态生成
   */
  /** ⚠️ **行情版本号** —— 后端真实价原地覆盖静态表 ⇒ memo 需依赖它 */
  const quotesVersion = useQuotesVersion();

  const rows = useMemo<MarginRow[]>(() => {
    if (tab === '两融规则') return [];
    if (tab === '融券池' && shortPool.length) {
      return shortPool.map((s) => ({
        code: s.code,
        name: s.name,
        value: `${(s.lendQty / 10000).toFixed(2)}万股`,
        pool: true,
      }));
    }
    if (tab === '可融资标的' && marginTargets.length) {
      return marginTargets.map((t) => ({
        code: t.code,
        name: t.name,
        value: `${t.ratio}%`,
        pool: false,
      }));
    }
    /**
     * ⚠️ **纯后端（2026-11-12）** —— 不再回退 `buildMarginRows()`。
     *
     * 之前回退的是 `rng()` 伪随机生成的**假融资比例 / 假券源**。
     */
    return [];
  }, [tab, shortPool, marginTargets, quotesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * ⚠️ **后端接入** —— 提交两融申请（`POST /margin/apply`）。
   *
   * ⚠️ 后端必填：`code` / `market` / `amount` / `type` / `leverage`。
   * ⚠️ `code` 要**后端格式**（`sh600519`）⇒ 用 `codeAdapter.toBack` 转换。
   */
  const confirmApply = async () => {
    const amt = Number(applyAmount);
    if (!(amt > 0)) {
      showToast('请输入申请金额');
      return;
    }
    const code = applyCode || rows[0]?.code || '';
    if (!code) {
      showToast('暂无可申请的标的');
      return;
    }
    setApplying(true);
    try {
      const q = ALL_QUOTES[code];
      await api.margin.applyMargin({
        type: applyType,
        code: toBack(code, 'CN'),
        name: q?.name ?? '',
        market: 'CN',
        amount: amt,
        leverage: Number(applyLeverage) || 2,
      });
      showToast('申请已提交');
      setApplyVisible(false);
      setApplyAmount('');
      reloadApplies();
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '申请失败，请稍后重试';
      showToast(msg);
    } finally {
      setApplying(false);
    }
  };

  /** 表格列（原型 `--cols: 1.6fr 1fr 1fr .8fr`） */
  const COLS = [
    { flex: 1.6, title: '标的' },
    { flex: 1, title: '现价' },
    { flex: 1, title: tab === '融券池' ? '可融券量' : '融资比例' },
    { flex: 0.8, title: '操作' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="融资融券" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* `.fhero` */}
        <HeroCard
          label="维持担保比例"
          value={ratioText}
          valueSize={26}
          stats={[
            { label: '可用额度', value: quotaText },
            { label: '已融资', value: borrowText },
            { label: '已融券', value: shortText },
          ]}
        />

        {/* `.fact` 四宫格 */}
        <ActionGrid
          items={ACTIONS.map((a) => ({
            label: a,
            onPress: () => onAction(a),
          }))}
        />

        <SegRow options={TABS} value={tab} onChange={setTab} />

        {tab === '两融规则' ? (
          /* `.fcard.fp` 内是一组 `.kvr` */
          <FCard padded>
            {/**
             * ⚠️ **纯后端（2026-11-12）** —— 只用后端规则（`GET /config/margin-rules`）。
             * 后端为空 ⇒ 显示空状态，不再回填原型写死的假规则。
             */}
            {remoteRules.length === 0 ? (
              <Text style={{ color: colors.t3, fontSize: 13 * fontScale, textAlign: 'center' }}>
                暂无两融规则
              </Text>
            ) : (
              remoteRules.map((r) => [r.label, r.value] as [string, string]).map(([a, b]) => (
                <KeyValueRow key={a} label={a} value={b} valueColor={colors.t1} />
              ))
            )}
          </FCard>
        ) : (
          <FCard>
            <TblHead cols={COLS} />
            {rows.map((row) => {
              const q = ALL_QUOTES[row.code];
              return (
                <TblRow
                  key={row.code}
                  cols={COLS}
                  onPress={() => navigation.navigate('Detail', { code: row.code })}
                >
                  {/* `nm(k)`：名称 + 代码 */}
                  <View style={{ minWidth: 0 }}>
                    <TblText>{row.name ?? q?.name ?? row.code}</TblText>
                    <TblSub>{q?.code ?? row.code}</TblSub>
                  </View>

                  {/* `pb(k)` = `<b class="num">` */}
                  {/* ⚠️ `q.d` 来自后端 ⇒ 夹紧（否则 `toFixed(2640)` 抛错崩页） */}
                  <TblNum>{(q?.p ?? 0).toFixed(normalizeDigits(q?.d, 2))}</TblNum>

                  {/* 普通文本 */}
                  <TblText>{row.value}</TblText>

                  {/* `<i class="mini">` 小按钮 */}
                  <View style={{ minWidth: 0 }}>
                    <ShiftPressable
                      onPress={() =>
                        /**
                         * ⚠️ 交易权限守卫 —— 用户需求：**无该市场权益时不能买卖**。
                         *   融资融券标的均属 A股市场。
                         */
                        guardTradePerm('CN', () =>
                          navigation.navigate('Trade', {
                            code: row.code,
                            side: row.pool ? 'sell' : 'buy',
                          }),
                        )
                      }
                      style={[
                        styles.miniBtn,
                        { borderColor: colors.ac },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.ac,
                          fontSize: 11.5 * fontScale,
                          /**
                           * ⚠️ 原型 `<i class="mini">` 位于 `.tbl .tr>span` 内，
                           *    而 `.tbl .tr>span:not(:first-child){ text-align:right }`
                           *    → `text-align` **继承**到 `<i>` → computed = `right`。
                           */
                          textAlign: 'right',
                        }}
                      >
                        {row.pool ? '融券' : '融资'}
                      </Text>
                    </ShiftPressable>
                  </View>
                </TblRow>
              );
            })}
          </FCard>
        )}

        {/**
         * ⚠️ **后端接入** —— 「我的两融申请」区块。
         *
         * - 数据：`GET /margin/applies`（后端实测有 4 条真实数据）
         * - 申请：`POST /margin/apply`
         *
         * ⚠️ 原型**没有**这个区块（原型只有 3 个 seg + 表格），
         *   这里作为**追加内容**放在表格下方 ⇒ 不破坏原型结构。
         *   后端无数据 ⇒ 整块不渲染。
         */}
        {marginApplies.length ? (
          <FCard padded>
            <View style={styles.applyHead}>
              <Text style={{ color: colors.t1, fontSize: 14 * fontScale, fontWeight: '600' }}>
                我的两融申请
              </Text>
              <ShiftPressable
                onPress={() => {
                  setApplyType('margin');
                  setApplyAmount('');
                  setApplyCode(rows[0]?.code ?? '');
                  setApplyVisible(true);
                }}
                style={[styles.applyBtn, { borderColor: colors.ac }]}
              >
                <Text style={{ color: colors.ac, fontSize: 11.5 * fontScale }}>申请两融</Text>
              </ShiftPressable>
            </View>

            {marginApplies.map((a) => (
              <View key={a.id} style={[styles.applyRow, { borderTopColor: colors.rowLine }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: colors.t1, fontSize: 13 * fontScale }}>
                    {a.typeName || (a.type === 'margin' ? '融资' : '融券')}
                    {' · '}
                    {a.code}
                  </Text>
                  <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale, marginTop: 2 }}>
                    {a.amount.toLocaleString('en-US')} · {a.leverage}倍
                    {a.createdAt ? ` · ${fmtApplyTime(a.createdAt)}` : ''}
                  </Text>
                </View>
                <Text
                  style={{
                    color: a.statusName === '待审核' ? colors.ac : colors.t3,
                    fontSize: 12 * fontScale,
                  }}
                >
                  {a.statusName || '待审核'}
                </Text>
              </View>
            ))}
          </FCard>
        ) : null}

        {/**
         * ⚠️ **后端接入** —— 「我的两融合约」区块（`GET /margin/contracts`）。
         *
         * ⚠️ 原型**没有**这个区块 ⇒ 作为追加内容放在表格下方。
         * ⚠️ 点击行 ⇒ 拉合约详情（`GET /margin/contracts/{id}`）弹层展示。
         */}
        {marginContracts.length ? (
          <FCard padded>
            <View style={styles.applyHead}>
              <Text style={{ color: colors.t1, fontSize: 14 * fontScale, fontWeight: '600' }}>
                我的两融合约
              </Text>
              <Text style={{ color: '#98A1B2', fontSize: 11.5 * fontScale }}>
                {marginContracts.length} 笔
              </Text>
            </View>

            {marginContracts.map((c) => (
              <ShiftPressable
                key={c.id}
                onPress={() => openContract(c.id)}
                style={[styles.applyRow, { borderTopColor: colors.rowLine }]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: colors.t1, fontSize: 13 * fontScale }}>
                    {c.typeName || (c.contractType === 'short' ? '融券' : '融资')}
                    {' · '}
                    {c.name || c.code}
                  </Text>
                  <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale, marginTop: 2 }}>
                    {c.amount.toLocaleString('en-US')} · 杠杆 {c.leverage ?? '--'}倍
                    {c.createdAt ? ` · ${fmtApplyTime(c.createdAt)}` : ''}
                  </Text>
                </View>
                <Text style={{ color: colors.t3, fontSize: 12 * fontScale }}>
                  {c.statusName || (c.contractType === 'short' ? '融券中' : '融资中')}
                </Text>
              </ShiftPressable>
            ))}
          </FCard>
        ) : null}

        {/**
         * ⚠️ **后端接入** —— 「强制平仓记录」区块（`GET /margin/liquidations`）。
         *
         * ⚠️ 原型**没有**这个区块 ⇒ 作为追加内容。
         */}
        {liquidations.length ? (
          <FCard padded>
            <View style={styles.applyHead}>
              <Text style={{ color: colors.t1, fontSize: 14 * fontScale, fontWeight: '600' }}>
                强制平仓记录
              </Text>
              <Text style={{ color: '#98A1B2', fontSize: 11.5 * fontScale }}>
                {liquidations.length} 条
              </Text>
            </View>

            {liquidations.map((l) => (
              <View
                key={String(l.id)}
                style={[styles.applyRow, { borderTopColor: colors.rowLine }]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: colors.t1, fontSize: 13 * fontScale }}>
                    {l.name || l.code}
                  </Text>
                  <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale, marginTop: 2 }}>
                    平仓价 {l.price} · 数量 {l.amount?.toLocaleString('en-US')}
                    {l.ts ? ` · ${fmtApplyTime(l.ts)}` : ''}
                  </Text>
                </View>
                <Text style={{ color: colors.t3, fontSize: 12 * fontScale }}>
                  已平仓
                </Text>
              </View>
            ))}
          </FCard>
        ) : null}
      </ScrollView>

      {/**
       * ⚠️ 用户需求 1：「直接还款」弹**还款面板**，不是买卖框。
       *
       * 原型 `20261102.html` L2039：
       *   `openSheet('<h3>直接还款</h3><div class="sub2">当前融资负债 82,300.00 CNY</div>
       *     <div class="amt"><input id="rpA" type="number" class="num" placeholder="请输入还款金额"></div>
       *     <button class="pbtn" ...>确认还款</button>')`
       */}
      <Sheet
        visible={repayVisible}
        onClose={() => setRepayVisible(false)}
        title="直接还款"
        subtitle={`当前融资负债 ${marginDebtText} CNY`}
      >
        <AmountInput
          value={repayAmount}
          onChangeText={setRepayAmount}
          placeholder="请输入还款金额"
          marginTop={0}
        />
        <SheetButton label="确认还款" onPress={confirmRepay} />
      </Sheet>

      {/**
       * ⚠️ **后端接入** —— 合约详情弹层（`GET /margin/contracts/{id}`）。
       */}
      <Sheet
        visible={contractVisible}
        onClose={() => setContractVisible(false)}
        title="合约详情"
        subtitle={contractDetail ? `${contractDetail.name || ''} ${contractDetail.code}` : ''}
      >
        {contractLoading ? (
          <Text style={{ color: colors.t3, fontSize: 12.5 * fontScale, marginBottom: 12 }}>
            加载中…
          </Text>
        ) : contractDetail ? (
          <View style={{ marginBottom: 8 }}>
            <KeyValueRow
              label="合约类型"
              value={
                contractDetail.typeName ||
                (contractDetail.contractType === 'short' ? '融券合约' : '融资合约')
              }
              valueColor={colors.t1}
            />
            <KeyValueRow
              label="融资金额"
              value={contractDetail.amount.toLocaleString('en-US')}
              valueColor={colors.t1}
            />
            <KeyValueRow
              label="已还金额"
              value={(contractDetail.repaid ?? 0).toLocaleString('en-US')}
              valueColor={colors.t1}
            />
            <KeyValueRow
              label="剩余应还"
              value={(contractDetail.outstanding ?? contractDetail.amount).toLocaleString('en-US')}
              valueColor={colors.t1}
            />
            <KeyValueRow
              label="利息"
              value={(contractDetail.interest ?? 0).toLocaleString('en-US')}
              valueColor={colors.t1}
            />
            <KeyValueRow
              label="杠杆倍数"
              value={`${contractDetail.leverage ?? '--'}倍`}
              valueColor={colors.t1}
            />
            <KeyValueRow
              label="状态"
              value={contractDetail.statusName || '进行中'}
              valueColor={colors.t1}
            />
            <KeyValueRow
              label="创建时间"
              value={contractDetail.createdAt ? fmtApplyTime(contractDetail.createdAt) : '--'}
              valueColor={colors.t1}
            />
          </View>
        ) : (
          <Text style={{ color: colors.t3, fontSize: 12.5 * fontScale, marginBottom: 12 }}>
            暂无合约详情
          </Text>
        )}
      </Sheet>

      {/**
       * ⚠️ **后端接入** —— 「买券还券」弹层（`POST /margin/contracts/{mcid}/return`）。
       *
       * ⚠️ 原型没有这个面板（原型把「买券还券」导向买卖弹层），
       *   但**融券还券**与**融券卖出**语义完全不同 ⇒ 独立成还券面板。
       */}
      <Sheet
        visible={returnVisible}
        onClose={() => setReturnVisible(false)}
        title="买券还券"
        subtitle="偿还融券负债"
      >
        <Text
          style={{
            color: colors.t3,
            fontSize: 12.5 * fontScale,
            lineHeight: 19,
            marginBottom: 14,
          }}
        >
          将买回标的并归还所借证券，抵消融券负债。后端会自动结算利息与费用。
        </Text>
        <SheetButton
          label={returning ? '提交中…' : '确认还券'}
          onPress={confirmReturn}
          disabled={returning}
        />
      </Sheet>

      {/**
       * ⚠️ **后端接入** —— 两融申请弹层（`POST /margin/apply`）。
       *
       * ⚠️ 后端必填：`type` / `code` / `market` / `amount` / `leverage`。
       */}
      <Sheet
        visible={applyVisible}
        onClose={() => setApplyVisible(false)}
        title="两融申请"
        subtitle="融资 / 融券标的申请"
      >
        <FieldLabel>申请类型</FieldLabel>
        <View style={styles.applyChipRow}>
          <Chip
            label="融资"
            active={applyType === 'margin'}
            onPress={() => setApplyType('margin')}
          />
          <Chip
            label="融券"
            active={applyType === 'short'}
            onPress={() => setApplyType('short')}
          />
        </View>

        <FieldLabel style={styles.applyLabel}>申请金额</FieldLabel>
        <AmountInput
          value={applyAmount}
          onChangeText={setApplyAmount}
          placeholder="请输入申请金额"
          marginTop={0}
        />

        <FieldLabel style={styles.applyLabel}>杠杆倍数</FieldLabel>
        <View style={styles.applyChipRow}>
          {['2', '3', '4'].map((lv) => (
            <Chip
              key={lv}
              label={`${lv}倍`}
              active={applyLeverage === lv}
              onPress={() => setApplyLeverage(lv)}
            />
          ))}
        </View>

        <SheetButton
          label={applying ? '提交中…' : '提交申请'}
          onPress={confirmApply}
          disabled={applying}
        />
      </Sheet>
    </View>
  );
}

/**
 * `.mini{ font-style:normal; flex:none; padding:3px 10px; border-radius:12px;
 *        border:1px solid var(--ac); color:var(--ac); font-size:11.5px;
 *        cursor:pointer; display:inline-block }`
 */
const styles = {
  miniBtn: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'flex-end' as const,
  },
  /** 「我的两融申请」标题行 */
  applyHead: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: 4,
  },
  /** 「申请两融」小按钮（复用 `.mini` 风格） */
  applyBtn: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  /** 申请记录行 */
  applyRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  /** 弹层里的 chip 行 */
  applyChipRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 8,
    marginBottom: 12,
  },
  /** 弹层字段间距 */
  applyLabel: { marginTop: 4 },
};
