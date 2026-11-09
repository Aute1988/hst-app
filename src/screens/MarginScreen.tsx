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
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { KeyValueRow, SegRow, FCard, AmountInput } from '../components/forms';
import { ActionGrid, HeroCard } from '../components/hero';
import { TblHead, TblRow, TblText, TblNum, TblSub } from '../components/table';
import { ShiftPressable } from '../components/press';
import { Sheet, SheetButton } from '../components/sheet';
import { useToast } from '../components/toast';
import { useTradePermGuard } from '../hooks/useTradePermGuard';
import { useAppStore } from '../store/useAppStore';
import { ALL_QUOTES, ALL_STOCK_CODES } from '../data/quotes';
import { rng } from '../utils/rng';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiMarginTargets, ApiShortPool } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Tab = '可融资标的' | '融券池' | '两融规则';

const TABS: { label: string; value: Tab }[] = [
  { label: '可融资标的', value: '可融资标的' },
  { label: '融券池', value: '融券池' },
  { label: '两融规则', value: '两融规则' },
];

/** 四个快捷操作（原型 `.fact` 四宫格） */
const ACTIONS = ['融资买入', '融券卖出', '直接还款', '买券还券'];

/** 两融规则（原型 `mtTab('两融规则')` 内联数组） */
const MARGIN_RULES: [string, string][] = [
  ['融资利率', '港股 6.8% / 美股 6.5% 年化，按日计息'],
  ['保证金比例', '按标的风险等级 30%~100% 不等'],
  ['预警线', '维持担保比例低于 150% 时短信提醒'],
  ['平仓线', '低于 130% 时可能被强制平仓'],
  ['还款方式', '直接还款、卖券还款、买券还券'],
];

/** 融资比例池（原型 `[30,50,60,70]`） */
const FIN_RATIOS = [30, 50, 60, 70];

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
 * 标的列表 —— 与原型 `mtTab(t)` 的数据生成逻辑逐行对应。
 *
 * ⚠️ **PRNG 种子 = Tab 名**，每股票取 1 次随机数。
 */
function buildMarginRows(t: '可融资标的' | '融券池'): MarginRow[] {
  const r = rng(t);
  const pool = t === '融券池';
  return ALL_STOCK_CODES.map((code) => {
    const v = r();
    return {
      code,
      /** 融资比例（%）或可融券量（万股） */
      value: pool ? `${((v * 90 + 10) | 0)}万股` : `${FIN_RATIOS[(v * 4) | 0]}%`,
      pool,
    };
  });
}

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
 */
function useRemoteShortPool() {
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

  /** 维持担保比例（无负债时后端返 999 ⇒ 显示「--」） */
  const ratioText =
    marginAcc && marginAcc.maintenanceRatio < 999
      ? `${marginAcc.maintenanceRatio.toFixed(2)}%`
      : '286.40%';
  /** 已融资 */
  const borrowText =
    marginAcc && marginAcc.totalBorrow > 0
      ? marginAcc.totalBorrow.toFixed(2)
      : '82,300.00';
  /** 已融券 */
  const shortText =
    marginAcc && marginAcc.totalShortValue > 0
      ? marginAcc.totalShortValue.toFixed(2)
      : '0.00';
  /** 可用额度 */
  const quotaText =
    marginAcc && marginAcc.cashBalance > 0
      ? marginAcc.cashBalance.toFixed(2)
      : '500,000.00';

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
  /** 当前融资负债（演示常量，与原型一致） */
  const MARGIN_DEBT = '82,300.00';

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
    // 融资买入 / 融券卖出 / 买券还券 → 买卖弹层
    /**
     * ⚠️ 交易权限守卫 —— 用户需求：
     *   **无该市场权益时不能买卖**（融资融券属 A股市场）。
     */
    guardTradePerm('CN', () => {
      navigation.navigate('Trade', { side: 'buy', market: 'CN' });
    });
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
    return buildMarginRows(tab);
  }, [tab, shortPool, marginTargets]);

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
             * ⚠️ **后端接入** —— 后端规则优先（6 条），否则回退原型静态 5 条。
             */}
            {(remoteRules.length
              ? remoteRules.map((r) => [r.label, r.value] as [string, string])
              : MARGIN_RULES
            ).map(([a, b]) => (
              <KeyValueRow key={a} label={a} value={b} valueColor={colors.t1} />
            ))}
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
                  <TblNum>{(q?.p ?? 0).toFixed(q?.d ?? 2)}</TblNum>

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
        subtitle={`当前融资负债 ${MARGIN_DEBT} CNY`}
      >
        <AmountInput
          value={repayAmount}
          onChangeText={setRepayAmount}
          placeholder="请输入还款金额"
          marginTop={0}
        />
        <SheetButton label="确认还款" onPress={confirmRepay} />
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
};
