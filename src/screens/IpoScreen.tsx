/**
 * 新股IPO —— 1:1 对应原型 `index.html` 的 **运行期** `F.新股IPO` / `ipoTab` / `ipoSub` / `ipoDo`
 *
 * ⚠️ 权威来源是**运行期**，不是静态快照 `组件/功能页/54_新股IPO·申购.html`。
 * 二者不一致（运行期把「申购/我的」双模式并入 `.seg` 四段式，快照是 `.ipo-ht` + `.ipo-sw`），
 * 以运行期为准（规范 0.2「最终态陷阱」）。
 *
 * 运行期 DOM（实测 `scripts/proto-page.mjs 新股IPO`）：
 *
 * ```html
 * <div class="fhero">
 *   <small>新股日历</small>
 *   <b>港美新股一站认购</b>
 *   <div class="frow3 num">
 *     <div><small>可认购</small>3</div>
 *     <div><small>待上市</small>1</div>
 *     <div><small>我的认购</small><span id="ipoMine">0</span></div>
 *   </div>
 * </div>
 * <div class="seg" id="ipoSeg">可认购 | 待上市 | 已上市 | 我的认购</div>
 * <div id="ipoBody">
 *   <div class="fcard fp">
 *     <div class="ih"><b>星海智能</b><span class="mk HK">HK</span><small>02718</small><em>可认购</em></div>
 *     <div class="kv4 num">
 *       <div><small>招股价</small>32.80</div>
 *       <div><small>每手</small>200股</div>
 *       <div><small>入场费</small>6,626.13</div>
 *       <div><small>截止</small>10-29 12:00</div>
 *     </div>
 *     <button class="fbtn">立即认购</button>
 *   </div>
 * </div>
 * ```
 *
 * 关键实测值（white 主题）：
 * - `.fhero`：`margin:12px 12px 0; padding:16px; radius:16px; border:1px solid #EEF1F6;
 *              box-shadow: 0 1px 2px rgba(16,32,72,.06), 0 4px 12px rgba(16,32,72,.06),
 *              inset 0 1px 0 rgba(255,255,255,.9)`
 * - `.fhero>small`：`font-size:12px; opacity:.75`（**不是** `.ipo-ht>small` 的 13.33px）
 * - `.fhero>b`：`font-size:26px; font-weight:700; margin:4px 0 12px`
 * - `.frow3`：`grid-template-columns:repeat(3,1fr); gap:8px; font-size:13.5px; font-weight:600; letter-spacing:.2px`
 * - `.frow3 small`：`display:block; opacity:.7; font-size:11px; font-weight:400; margin-bottom:2px`
 * - `.seg`：`padding:12px 12px 0; gap:8px`；选中项 `bg:var(--ac); color:#fff; radius:16px;
 *            padding:6px 14px; box-shadow:0 4px 10px var(--glow)`
 * - `.fcard.fp`：`margin:10px 12px 0; padding:14px; radius:14px; background:#fff;
 *                  box-shadow:var(--sh1),var(--hl); overflow:hidden`（**无描边**）
 * - `.ih`：`display:flex; align-items:center; gap:6px`；`b{font-size:15px}`
 * - `.ih .mk`：`font-size:10px; line-height:14px; padding:0 3px; radius:2px; color:#fff;
 *               font-weight:600`；HK `#E5484D` / US `#3E7BF2` / CN `#F0912C`
 * - `.ih small`：`color:#98A1B2; font-size:11px`
 * - `.ih em`：`margin-left:auto; font-style:normal; font-size:11px; color:var(--ac);
 *              background:var(--tint); padding:2px 8px; radius:10px; white-space:nowrap`
 * - `.kv4`：`grid-template-columns:repeat(4,1fr); gap:6px; font-size:13px; font-weight:600;
 *            letter-spacing:.2px; margin:10px 0 4px`
 * - `.kv4 small`：`display:block; font-size:10.5px; color:#98A1B2; font-weight:400; margin-bottom:2px`
 * - `.fbtn`：`display:block; width:100%; height:38px; margin-top:12px; radius:19px;
 *            background:var(--acg); color:#fff; font-size:14px; font-weight:500;
 *            box-shadow:0 6px 14px var(--glow)`
 * - `.kvr`：`display:flex; justify-content:space-between; gap:12px; padding:7px 0; font-size:12.5px`
 * - `.empty`：`text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px`
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss, glowShadowCss } from '../theme/shadows';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import { NavBar } from '../components/ui';
import { SegRow, FCard, Chip } from '../components/forms';
import { HeroGradient, GridTexture, GradientButton } from '../components/hero';
import { ShiftPressable, ScalePressable } from '../components/press';
import { Sheet } from '../components/sheet';
import { useToast } from '../components/toast';
import { useAccountGuard } from '../hooks/useAccountGuard';
import { useTradePermGuard } from '../hooks/useTradePermGuard';
import { isAuditMode } from '../utils/audit';
import { waitForToken } from '../api/tokenReady';
import { ipoFlow3, toSubWord } from '../utils/flow3';
import * as api from '../api';
import type { ApiIpoItem, ApiIpoMine, ApiIpoStatus } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Ipo'>;

/**
 * 原型 `const IPOS`（`index.html` L1735）—— **照搬写死值**，不做任何推算
 * （规范 0.4.1）。
 *
 * 字段：`n` 名称 / `c` 代码 / `m` 市场 / `p` 招股价 / `lot` 每手股数 / `fee` 入场费 /
 *       `end` 截止 / `list` 上市日 / `x` 超购倍数 / `st` 状态 / `gain` 首日表现
 */
interface ProtoIpo {
  n: string;
  c: string;
  m: 'HK' | 'US' | 'CN';
  p: string;
  lot: number;
  fee: string;
  end: string;
  list: string;
  x: string;
  st: '可申购' | '待上市' | '已上市';
  /**
   * ⚠️ **2026-11-14 实测新增** —— 状态**展示文案**。
   *
   * 后端已上市的新股把首日表现塞在 `status` 里（如 `首日收盘 +32.5`），
   * ⇒ 归类用 `st`（`已上市`），展示用 `stText`（原文案）。
   */
  stText?: string;
  gain?: string;
  /**
   * ⭐ **v2.8（2026-11-14 实测）** —— 后端**权威**的可认购标记。
   *
   * `GET /ipo/list` 现在返回 `canSub: boolean`（后端按服务器时间 + 截止时间算），
   *   ⇒ 前端**不再自己猜**截止时间，直接用后端判定。
   *
   * 实测：`02718`/`07638`/`688799` → `canSub: true`；
   *       `02698`/`301688`/`02512`/`06889`/`VRCA` → `canSub: false`。
   */
  canSub?: boolean;
  /** ⭐ v2.8：后端服务器时间（毫秒时间戳） */
  serverTime?: number;
}

/**
 * ⚠️ **2026-11-12：静态新股列表 `IPOS` 已移除** ——
 * 之前后端 `/ipo/list` 为空时回退这份**假新股清单**。
 * ⇒ 现在新股列表**只来自后端**。
 */

/* ------------------------------------------------------------------ *
 * ⚠️ **2026-11-14 全接口实测修正**
 * ------------------------------------------------------------------ */

/**
 * 超购倍数（`oversub`）→ 展示文案。
 *
 * ⚠️ **后端实测返回的是字符串**（`"850倍"` / `null`），**不是数字**。
 * ⇒ 旧代码 `${i.oversub}倍` 会渲染成「850倍倍」。
 *
 * 兼容三种形态：字符串（带「倍」后缀）/ 裸数字 / `null`。
 */
export function formatOversub(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  const s = String(v).trim();
  if (!s) return '—';
  return s.endsWith('倍') ? s : `${s}倍`;
}

/**
 * 后端 `status` → 前端分组（`可认购` / `待上市` / `已上市`）。
 *
 * ⚠️ **实测（2026-11-14）**：后端已上市的新股返回的是**首日表现文案**
 *   （`首日收盘 +32.5` / `首日收盘 -5.20` / `首日收盘 +18.6`），
 *   而不是 `'已上市'` ⇒ 旧代码按 `i.st === '已上市'` 筛选**永远筛不出来**。
 *
 * 判定顺序：
 *  1. 已是三个标准值之一 ⇒ 原样返回
 *  2. 含「首日」/「已上市」⇒ `已上市`
 *  3. 含「待上」⇒ `待上市`
 *  4. 兜底 `可认购`
 */
export function ipoStatusBucket(status: string): ProtoIpo['st'] {
  const s = (status ?? '').trim();
  if (s === '可申购' || s === '待上市' || s === '已上市') return s;
  /**
   * ⚠️ **后端文案不改** —— `/ipo/list` 返回的 `status` 仍是「可认购」
   *   （实测 `stats` 键名也是 `可认购`）⇒ 这里**映射**到前端展示词「可申购」。
   */
  if (s === '可申购') return '可申购';
  if (s.includes('首日') || s.includes('已上市')) return '已上市';
  if (s.includes('待上')) return '待上市';
  return '可申购';
}

/**
 * 申购手数选项。
 *
 * ⚠️ **2026-11-15 用户需求** —— 「申购手数多加点选项，1 2 5 10 20 50 100」
 * ⇒ 在原型 `['1','2','5','10','20']` 基础上补上 `50` / `100`。
 */
const LOTS_OPTIONS = ['1', '2', '5', '10', '20', '50', '100'];

/**
 * ⚠️ 用户需求 6：**新股只能现金申购，融资申购按钮删除**
 * —— 原型 `WAYS = ['现金认购', '融资认购(10倍)']`，
 *    这里只保留「现金认购」，且**不渲染**（单一选项无需让用户选）。
 *
 * ⭐ **2026-11-15 用户需求** —— 「新股的现金申购文字改 认缴申购」
 * ⇒ `WAY` 从 `现金申购` 改为 `认缴申购`（**全局唯一来源**，
 *   申购弹层 + 「我的申购」卡片 + 申购记录列表都读它）。
 */
const WAY = '认缴申购';

/** 原型 `.mk` 的市场徽标配色（`index.html` L117） */
const MK_COLOR: Record<ProtoIpo['m'], string> = {
  HK: '#E5484D',
  US: '#3E7BF2',
  CN: '#F0912C',
};

/** 我的认购记录（原型 `FS.ipo`，演示用） */
interface MyIpo {
  c: string;
  lots: number;
  way: string;
  res?: string;
  /** ⚠️ **后端接入** —— 标的名称（后端 `GET /ipo/my` 返回）。 */
  n?: string;
  /** ⚠️ **后端接入** —— 认购金额（后端返回）。 */
  amt?: number;
  /**
   * ⚠️ **2026-11-14 新增** —— 后端 `IpoOrder.status` 原始值。
   *
   * 后端枚举（v2.8，共 9 个）：
   *   `pending`（已认购待审核）| `won`（已中签待认缴）| `lost`（未中签）|
   *   `rejected`（认购无效）| `paid`（已认缴待上市）| `listed`（已上市）|
   *   `forfeit`（逾期未认缴）| `cancelled`（已撤销）
   */
  status?: ApiIpoStatus;
  /**
   * ⚠️ **2026-11-14 新增** —— 认缴（缴款）状态。
   *
   * - `'unpaid'` = 待认缴（中签后、尚未缴款）
   * - `'paid'`   = 已认缴（已完成缴款）
   *
   * ⭐ **v2.8 起后端直接给 `status: 'paid'`** ⇒ 不再需要前端推导，
   *   这里保留推导作为**后端未升级时的兜底**。
   */
  payState?: 'unpaid' | 'paid';
  /**
   * ⭐ **v2.8** —— 数据库主键（`POST /ipo/cancel` / `POST /ipo/pay` 的入参）。
   * ⚠️ 不是业务 id `IPO2026...`。
   */
  dbId?: number;
  /** ⭐ **v2.8** —— 四阶段进度 `1认购 2审核 3认缴 4上市` */
  stage?: number;
  /** ⭐ **v2.8** —— 后端状态文案（如「已中签待认缴」） */
  statusName?: string;
  /** ⭐ **v2.8** —— 是否可撤销 */
  canCancel?: boolean;
  /** ⭐ **v2.8** —— 是否可认缴 */
  canPay?: boolean;
  /** ⭐ **v2.8** —— 认缴截止时间（毫秒时间戳） */
  payDeadline?: number | null;
  /** ⭐ **v2.8** —— 获配金额 */
  allotAmount?: number;
  /** ⭐ **v2.8** —— 获配股数 */
  allotShares?: number;
}

/**
 * 认缴状态推导（前端兜底逻辑，详见 `MyIpo.payState`）。
 *
 * @param status  后端 `IpoOrder.status`（`pending` / `won` / `lost`）
 * @param res     后端 `result` 文案（`已中签` / `未中签` / `null`）
 * @param ipoSt   该新股在 `GET /ipo/list` 里的状态分组（`可认购`/`待上市`/`已上市`）
 * @param listDate 该新股的**上市日**（`GET /ipo/list` 的 `list` 字段，如 `11-03`）
 */
export function deriveIpoPayState(
  status?: string,
  res?: string,
  ipoSt?: string,
  listDate?: string,
): 'unpaid' | 'paid' | undefined {
  /**
   * ⭐ **v2.8（2026-11-14）** —— 后端已直接给 `status: 'paid'`（已认缴）
   *   ⇒ **优先信任后端状态**，不再靠推导。
   */
  if (status === 'paid' || status === 'listed') return 'paid';
  /**
   * ⭐ **v2.8** —— `forfeit`（逾期未认缴）= 未缴款 ⇒ 待认缴（可重新认购）
   */
  if (status === 'forfeit') return 'unpaid';

  const won = status === 'won' || (!!res && /中签/.test(res) && !/未/.test(res));
  if (!won) return undefined;

  /**
   * ⚠️ **2026-11-14 P1-5 修复** —— 「已认缴」之前**永远推不出来**。
   *
   * 根因：`GET /ipo/list` 限 200 条，且随新股上市而滚动
   *   ⇒ **已上市的新股会从列表里滚出** ⇒ 反查不到 `ipoSt`
   *   ⇒ `ipoSt === '已上市'` 恒为假 ⇒ 一律判成 `'unpaid'`
   *   ⇒ 「已认缴」分段**永远为空**，
   *     用户明明已缴款却一直被提示「待认缴」⇒ **可能重复缴款**。
   *
   * ⇒ 现在按可靠性从高到低三级判定：
   *   ① **上市日已过** ⇒ 已上市 ⇒ 必然已缴款 ⇒ `'paid'`
   *      （比 `status` 更可靠 —— 后端 `status` 是**首次上市当天**写死的，
   *        之后不再更新）
   *   ② `ipoSt === '已上市'` ⇒ `'paid'`
   *   ③ `ipoSt === '待上市'` / `'可认购'` ⇒ 尚未上市 ⇒ `'unpaid'`
   *   ④ **反查不到该新股**（已从列表滚出）⇒ **无法判定** ⇒ `undefined`
   *      ⇒ 宁可不显示「认缴状态」，也**不给错状态**（避免误导用户重复缴款）。
   */
  if (hasListed(listDate)) return 'paid';
  if (ipoSt === '已上市') return 'paid';
  if (ipoSt === '待上市' || ipoSt === '可申购') return 'unpaid';
  /** ⚠️ 查不到 ⇒ 不猜 */
  return undefined;
}

/**
 * ⚠️ **2026-11-14 P1-5** —— 上市日是否已过。
 *
 * `GET /ipo/list` 的 `list` 字段是 **`MM-DD`**（如 `11-03`），
 *   **不含年份** ⇒ 按**当前年份**解析。
 *
 * - 解析不出来（`'--'` / 空 / 非法格式）⇒ 返回 `false`（不据此判定）。
 * - 今年该月日已过 ⇒ `true`。
 * - 跨年边界：若解析出的日期比「现在」晚 6 个月以上 ⇒ 认为属于**去年**
 *   （新股一般不会提前半年上市）。
 */
function hasListed(listDate?: string): boolean {
  const s = (listDate ?? '').trim();
  if (!s || s === '--') return false;
  const m = /^(\d{1,2})[-/月](\d{1,2})/.exec(s);
  if (!m) return false;
  const mo = Number(m[1]);
  const day = Number(m[2]);
  if (mo < 1 || mo > 12 || day < 1 || day > 31) return false;
  const now = new Date();
  let d = new Date(now.getFullYear(), mo - 1, day, 0, 0, 0, 0);
  /** 跨年兜底：解析结果比现在晚 6 个月以上 ⇒ 认为是去年的日期 */
  if (d.getTime() - now.getTime() > 180 * 24 * 3600 * 1000) {
    d = new Date(now.getFullYear() - 1, mo - 1, day, 0, 0, 0, 0);
  }
  return d.getTime() <= now.getTime();
}

/**
 * ⚠️ **2026-11-12：静态认购记录 `MY_IPOS` 已移除** ——
 * 「我的新股」只显示后端 `GET /ipo/my` 的真实记录 + 本次会话新增。
 */

/**
 * 原型 `F.新股IPO` / `ipoMode(m,t)` —— **运行期有两个模式**：
 *   - `申购`：标题「A股 · 港股 新股一站申购」，Hero 右上角 `.ipo-sw` 切换器选中「申购」
 *   - `我的`：标题「我的新股」，Hero 右上角选中「我的」
 *
 * ⚠️ 旧实现把「我的认购」混进了 `.seg` 的第四个 Tab，
 *    且 hero 标题写死「港美新股一站认购」→ 与原型不符（用户需求 18）。
 *
 * 原型 `index.html` L2044-2051：
 * ```js
 * function ipoMode(m,t){
 *   IPOM.m=m;
 *   fill('ipoSw',['申购','我的'].map(x=>`<span class="${x===m?'on':''}" onclick="ipoMode('${x}')">${x}</span>`).join(''));
 *   if(m==='申购'){
 *     fill('ipoTitle','A股 · 港股 新股一站申购');
 *     fill('ipoStat',`<div><small>可认购</small>${n('可认购')}</div>
 *                      <div><small>待上市</small>${n('待上市')}</div>
 *                      <div><small>我的认购</small><span id="ipoMine">${M.length}</span></div>`);
 *     ipoTab(['可认购','待上市','已上市'].includes(t)?t:'可认购')
 *   } else {
 *     fill('ipoTitle','我的新股');
 *     fill('ipoStat',`<div><small>认购总数</small>${M.length}</div>
 *                      <div><small>冻结金额</small>${money(fz)}</div>
 *                      <div><small>中签</small>${win}</div>`);
 *     myTab(t&&['全部','已中签','待中签','未中签'].includes(t)?t:'全部')
 *   }
 * }
 * ```
 */
type IpoMode = '申购' | '我的';
/** 申购模式的 3 个 Tab（原型 `ipoTab`） */
type SubTab = '可申购' | '待上市' | '已上市';
/**
 * 我的模式的 Tab（原型 `myTab`）。
 *
 * ⚠️ **2026-11-14 用户需求** —— 在原 4 个（`全部`/`已中签`/`待中签`/`未中签`）基础上
 *    **补上「待认缴」与「已认缴」**两个分段。
 *
 * 语义（港股/美股 A 股 IPO 流程）：
 *   - 申购 → 摇号 → **中签** → **缴款（认缴）** → 上市
 *   - 「待认缴」= 已中签但尚未缴款
 *   - 「已认缴」= 已中签且已完成缴款
 */
/**
 * 我的认购记录的 Tab（**v2.8 三态**）。
 *
 * ⭐ **2026-11-15 用户需求** ——
 *   「认购不可撤销。然后需要配合加页面和按钮，一个申购状态，一个已认缴状态，
 *    一个完成状态。有三个状态。……新股和配售的逻辑一样。」
 *
 * ⇒ 原来 7 段（`全部`/`待中签`/`已中签`/`待认缴`/`已认缴`/`已撤销`/`已失效`）
 *   收敛为 **4 段**（`全部` + **三态**），与战略配售**完全一致**。
 *
 * ⭐ **2026-11-15 用户修正** ——
 *   「已认缴状态，其实应该叫认缴状态。认缴状态有好几个，接口有。」
 * ⇒ ② 段名 **`已认缴状态` → `认缴状态`**（原名不准 —— 该段里也装着
 *   「还没认缴」的记录）；细分档位见 `src/utils/flow3.ts` 的 `PayState`。
 *
 * 三态语义（新股 ↔ 配售 一一对应）：
 *   - **申购状态** —— 已提交认购，等中签 / 审核
 *     （新股 `pending`/`lost`/`rejected`/`cancelled` ↔ 配售 `0`/`2`/`5`）
 *   - **认缴状态** —— 中签后的缴款阶段（**多阶段**）
 *     （新股 `won`/`forfeit`/`paid` ↔ 配售 `1`/`3`）
 *     细分：待认缴 / 认缴中 / 已认缴 / 逾期未认缴
 *   - **完成状态** —— 已上市 / 已转持仓（终态）
 *     （新股 `listed` ↔ 配售 `4`）
 *
 * ⚠️ **筛选在前端做** —— 实测后端对未知 `status` 值会忽略过滤、返回全量。
 */
type MineTab = '全部' | '申购状态' | '认缴状态' | '完成状态';

const SUB_TABS: SubTab[] = ['可申购', '待上市', '已上市'];
const MINE_TABS: MineTab[] = ['全部', '申购状态', '认缴状态', '完成状态'];

export function IpoScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down, upLight, downLight } = useTheme();
  const { showToast } = useToast();

  /** 受限功能守卫（对应原型 `needAcct()`） */
  const guardAccount = useAccountGuard('account');
  /**
   * ⚠️ 交易权限守卫 —— 用户需求：
   *   **港股 / 美股新股申购需先开通该市场交易权限。**
   */
  const guardTradePerm = useTradePermGuard();

  /**
   * 模式：`申购` / `我的`（原型 `IPOM.m`）。
   * 深链 `?tab=我的认购` / `?tab=mine` → 直接进入「我的」模式。
   */
  const rawTab = (route.params?.tab as string) ?? '';
  const [mode, setMode] = useState<IpoMode>(
    rawTab === '我的申购' || rawTab === 'mine' ? '我的' : '申购',
  );
  const [subTab, setSubTab] = useState<SubTab>('可申购');
  const [mineTab, setMineTab] = useState<MineTab>('全部');

  /** 申购弹层状态 */
  const [subscribing, setSubscribing] = useState<ProtoIpo | null>(null);
  const [lots, setLots] = useState('1');
  /**
   * ⚠️ 用户需求 6：**只能现金申购**
   * —— 认购方式固定为「现金认购」，不再让用户选择（融资申购按钮已删除）。
   */
  const way = WAY;
  /**
   * 认购记录变更计数 —— 用于在本地记录（`localMy`）变更后触发重渲染。
   *
   * ⚠️ **2026-11-14** —— `localMy` 现在已经是 `useState`（会自己触发重渲染），
   *   所以这个 tick **只在审计模式**下有意义（审计模式不写远端）。
   */
  const [, setMyTick] = useState(0);

  /**
   * ⚠️ **后端接入** —— 新股列表（`GET /ipo/list`）与我的认购（`GET /ipo/my`）。
   *
   * 后端实测当前**返回空数组**（测试账号无可认购新股）⇒ 保留静态 `IPOS` / `MY_IPOS`，
   * 后端一旦有数据自动生效。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteIpos, setRemoteIpos] = useState<ApiIpoItem[]>([]);
  const [remoteMine, setRemoteMine] = useState<ApiIpoMine['list']>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    /**
     * ⭐⭐⭐ **2026-11-28 P0 修复 —— 「市场页显示 3，点进来显示 0」**。
     *
     * ## 症状
     *
     * 市场页（港股 Tab）的 IPO 卡显示 **可申购 3**，点进新股页却显示 **0**。
     *
     * ## 根因（后端缺陷，不是前端过滤问题）
     *
     * `GET /ipo/list` **带 Authorization 头 ⇒ HTTP 500**（后端 `myIpo()`
     * 查 `part_ipo_order.price` —— 该列不存在 ⇒ SQL 报错）：
     *
     * ```
     * SQLSTATE[42S22]: Column not found: 1054 Unknown column 'price' in 'field list'
     * ```
     *
     * - 市场页卡片：首屏慢 ⇒ token 那时已恢复 ⇒ **带了 token** ⇒ 但市场页统计
     *   用的是**后端 `stats`**（`可认购: 3`）… 实测市场页显示的 3 来自**未带
     *   token / 带 token 都成功的那次**（后端在无 token 时不查 `myIpo()` ⇒ 200）。
     * - 新股页：立即带 token 请求 ⇒ **500** ⇒ 前端 catch ⇒ `remoteIpos = []`
     *   ⇒ 页面统计全 **0**。
     *
     * ## 修法
     *
     * `fetchIpoList()` 改成 **`auth: false`**（新股列表是公共数据）⇒ 不带 token
     * ⇒ 后端不查 `myIpo()` ⇒ **200 正常返回**。
     * ⇒ 两个页面拿的是同一份数据 ⇒ 数字必然一致。
     */
    api.content.fetchIpoList().then(
      (r) => {
        if (alive) setRemoteIpos(r?.list ?? []);
      },
      () => {},
    );
    /**
     * ⚠️ **我的认购需要 token**（`GET /ipo/my`）⇒ 等 token 就绪再拉。
     * 持久化里没 token ⇒ `waitForToken()` 立刻放弃，不拖慢首屏。
     */
    void (async () => {
      await waitForToken();
      if (!alive) return;
      try {
        const m = await api.content.fetchMyIpo();
        if (alive) setRemoteMine(m?.list ?? []);
      } catch {
        /* 我的认购失败不影响新股列表 */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **后端接入** —— 后端新股 → 前端 `ProtoIpo` 形状映射。
   */
  const ipoList = useMemo<ProtoIpo[]>(() => {
    /**
     * ⚠️ **2026-11-12：只用后端新股** ——
     * 之前后端为空时回退静态 `IPOS`（假新股列表）。
     */
    if (!remoteIpos.length) return [];
    return remoteIpos.map((i) => ({
      n: i.name,
      c: i.code,
      m: i.market === 'HK' ? 'HK' : i.market === 'US' ? 'US' : 'CN',
      p: i.price,
      lot: i.lot,
      fee: i.fee,
      end: i.end,
      list: i.list,
      /**
       * ⚠️ **2026-11-14 实测修正** —— `oversub` 后端返回的是**字符串**
       *   （`"850倍"` / `null`），**不是数字**。
       * ⇒ 旧代码 `${i.oversub}倍` 会渲染成「850倍倍」。
       */
      x: formatOversub(i.oversub),
      /**
       * ⚠️ **2026-11-14 实测修正** —— `status` 除了 `可认购` / `待上市`，
       *   已上市的标的返回的是**首日表现文案**（如 `首日收盘 +32.5`），
       *   而不是 `'已上市'` ⇒ 旧代码按 `i.st === '已上市'` 筛选永远筛不出来。
       */
      st: ipoStatusBucket(i.status),
      /** ⚠️ **2026-11-14 实测** —— 状态徽标展示**后端原文案**（认购→申购 归一） */
      stText: toSubWord(i.status),
      gain: i.gain != null ? `${i.gain >= 0 ? '+' : ''}${i.gain.toFixed(2)}%` : undefined,
      /**
       * ⭐ **v2.8** —— 后端权威的可认购标记
       */
      canSub: i.canSub,
      /** ⭐ v2.8：后端服务器时间 */
      serverTime: i.serverTime,
    }));
  }, [remoteIpos]);

  /**
   * ⚠️ **后端接入** —— 我的认购记录。
   *
   * ⚠️ 原本是模块级**可变**常量 `MY_IPOS`（认购动作直接 `push`），
   *   这里改为组件级 state —— **只用后端 + 本地新增**（不再回退静态 `MY_IPOS`）。
   */
  const [localMy, setLocalMy] = useState<MyIpo[]>([]);

  /**
   * ⚠️ **后端接入** —— 「查询中签」（`GET /ipo/my`）。
   *
   * ⚠️ 之前只是把本地记录的 `res` 改成「未中签」（假查询），
   *   现在改为**重新向后端拉取**中签结果。
   */
  const refreshMyIpo = useCallback(async () => {
    if (isAuditMode()) {
      setLocalMy((prev) =>
        prev.map((x) => (x.status ? x : { ...x, status: 'lost' as const })),
      );
      setMyTick((t) => t + 1);
      return;
    }
    try {
      const r = await api.content.fetchMyIpo();
      setRemoteMine(r?.list ?? []);
      showToast('中签结果已更新');
    } catch {
      showToast('查询失败，请稍后重试');
    }
  }, [showToast]);

  /**
   * ⭐ **v2.8** —— 新股认缴（`POST /ipo/pay`）
   *
   * ⚠️ **2026-11-14 实测缺陷** —— 同样因 `update_time` 字段缺失 ⇒ **HTTP 500**。
   */
  const paySubscription = useCallback(
    async (dbId?: number) => {
      if (!dbId) {
        showToast('无法认缴：该记录缺少主键');
        return;
      }
      try {
        await api.content.payIpoSubscription(dbId);
        showToast('认缴成功，等待上市');
        const r = await api.content.fetchMyIpo();
        setRemoteMine(r?.list ?? []);
      } catch (e) {
        showToast(e instanceof Error ? e.message : '认缴失败，请稍后重试');
      }
    },
    [showToast],
  );

  /**
   * ⚠️ **2026-11-14 P1-4 修复** —— 本地认购记录**不能被后端列表整段吞掉**。
   *
   * 原实现：
   *   `if (!remoteMine.length) return localMy;`
   *   `return remoteMine.map(...)`
   * ⇒ 只要 `remoteMine` 非空，**`localMy` 整个被丢弃**。
   *
   * 问题场景：用户刚认购完（写入 `localMy`），此时 `/ipo/my` 里已有**其它历史记录**
   *   ⇒ 新认购的那条在「我的新股」里**消失**
   *   ⇒ 用户以为没认购成功，**可能重复下单**。
   *
   * ⇒ 现在**合并**：`[...remoteMine, ...localMy 中后端没有的]`
   *   - 同一 code 以**后端**为准（后端数据更权威：含中签结果 / 金额）；
   *   - 后端没有的 code 保留本地记录（补上名称等展示字段）。
   */
  const myIpos = useMemo(() => {
    const fromRemote = remoteMine.map((m) => ({
      c: m.code,
      n: m.name,
      lots: m.lots,
      way: WAY,
      /**
       * ⚠️ **2026-11-14 P1-7 修复** —— 中签结果**不再兜底成 `'未中签'`**。
       *
       * 后端 `result` 为 `null` 表示**待中签**（还没公布）
       *   ⇒ 之前兜底成 `'未中签'`（非空字符串）导致：
       *     ① `mine.res` 恒为真 ⇒ 「查询中签」按钮**永远不显示**；
       *     ② 申购模式显示「未中签」而不是「待公布中签」⇒ **误导用户**。
       *
       * ⇒ 现在保持 `undefined`，由各渲染处按 `status` 兜底显示。
       */
      res: m.result ?? undefined,
      amt: m.amount,
      /** 后端原始状态（v2.8 共 9 个枚举值） */
      status: m.status,
      /**
       * ⭐ **v2.8** —— 数据库主键（撤销 / 认缴的入参）
       */
      dbId: m.dbId,
      /** ⭐ **v2.8** —— 四阶段进度 */
      stage: m.stage,
      /** ⭐ **v2.8** —— 后端状态文案 */
      statusName: m.statusName,
      /** ⭐ **v2.8** —— 是否可撤销 */
      canCancel: m.canCancel,
      /** ⭐ **v2.8** —— 是否可认缴 */
      canPay: m.canPay,
      /** ⭐ **v2.8** —— 认缴截止时间 */
      payDeadline: m.payDeadline,
      /** ⭐ **v2.8** —— 获配金额 */
      allotAmount: m.allotAmount,
      /** ⭐ **v2.8** —— 获配股数 */
      allotShares: m.allotShares,
      /**
       * ⚠️ **认缴状态** —— v2.8 起后端直接给 `status: 'paid'`；
       *   旧版本后端无此字段时按「中签 + 是否已上市」推导兜底。
       *   详见 `deriveIpoPayState()`。
       */
      payState:
        m.status === 'paid' || m.status === 'listed'
          ? 'paid'
          : m.canPay
            ? /**
             * ⭐ **v2.8** —— 后端说「可认缴」⇒ 一定**还没缴款** ⇒ 待认缴。
             *   （比「是否已上市」的推导更权威 —— 后端按 `pay_end_time` 判定。）
             */
              'unpaid'
            : deriveIpoPayState(
                m.status,
                m.result ?? undefined,
                ipoList.find((p) => p.c === m.code)?.st,
                ipoList.find((p) => p.c === m.code)?.list,
              ),
    }));
    const remoteCodes = new Set(fromRemote.map((m) => m.c));
    /** 后端还没有的本地记录 ⇒ 补进列表（避免用户以为没认购成功） */
    const fromLocal = localMy
      .filter((x) => !remoteCodes.has(x.c))
      .map((x) => {
        const ipo = ipoList.find((p) => p.c === x.c);
        return {
          ...x,
          /** 本地记录没有名称 ⇒ 从新股列表补 */
          n: x.n ?? ipo?.n,
          /**
           * ⚠️ **不要**把 `res` 兜底成 `'未中签'` ——
           *   本地待中签记录（`status === 'pending'`）的 `res` 应保持 `undefined`
           *   ⇒ 申购模式显示「待公布中签」，而不是误报「未中签」。
           */
          res: x.res,
          payState: deriveIpoPayState(x.status, x.res, ipo?.st, ipo?.list),
        };
      });
    return [...fromRemote, ...fromLocal];
  }, [remoteMine, localMy, ipoList]);

  /**
   * 「我的」模式的卡片数据 —— **以认购记录为基准**（原型 `myTab` 也是 `M=fsArr('ipo')`）。
   *
   * ⚠️ **2026-11-14 修正** —— 旧实现以 `ipoList`（`GET /ipo/list`）为基准反查，
   *    导致：
   *    1. 后端 `/ipo/list` 限 200 条且会随新股上市而变化，
   *       **已认购但已从列表消失的标的会整条丢失**；
   *    2. 「待认缴 / 已认缴」这两个分段需要每条记录各自的**状态**，
   *       以列表为基准时状态只能靠反查猜。
   *    ⇒ 改为**以 `myIpos`（`GET /ipo/my`）为基准**，`ipoList` 只用于补新股信息
   *      （招股价 / 每手 / 上市日）。
   */
  const mineCards = useMemo(() => {
    return myIpos.map((m) => {
      const ipo = ipoList.find((p) => p.c === m.c);
      return {
        mine: m,
        name: m.n ?? ipo?.n ?? m.c,
        code: m.c,
        market: ipo?.m ?? ('HK' as ProtoIpo['m']),
        price: ipo?.p ?? '--',
        lot: ipo?.lot ?? 0,
        listDate: ipo?.list ?? '--',
        end: ipo?.end ?? '--',
        /** 认购金额（优先用后端 `amount`，否则按招股价 × 每手 × 手数算） */
        amount:
          m.amt ??
          (ipo ? Number(ipo.p) * ipo.lot * m.lots : 0),
      };
    });
  }, [myIpos, ipoList]);

  /** 当前列表（原型 `ipoTab` 的 `L` 计算） —— **申购模式** */
  const subList = useMemo(() => ipoList.filter((i) => i.st === subTab), [
    subTab,
    ipoList,
  ]);

  /**
   * 当前列表（原型 `myTab` 的 `L` 计算） —— **我的模式**
   *
   * ⭐ **v2.8（2026-11-15）** —— 收敛为**三态**分段。
   *
   * ⚠️ **必须在前端过滤** —— 实测后端 `?status=<未知值>` 会**忽略过滤、返回全量**
   *   （`?status=bogus` ≡ `?status=all`），而后端有 9 态、前端只要 3 态 ⇒ 只能前端筛。
   *
   * 三态归并见 `src/utils/flow3.ts` 的 `ipoFlow3()`：
   *   - **申购状态** —— `pending`（已认购待审核）/ `lost` / `rejected` / `cancelled`
   *   - **认缴状态** —— `won`（已中签待认缴）/ `forfeit`（逾期未认缴）/ `paid`（已认缴待上市）
   *   - **完成状态** —— `listed`（已上市）
   */
  const mineList = useMemo(() => {
    return mineCards.filter((c) => {
      const m = c.mine;
      const f = ipoFlow3(m.status, m.statusName, m.canPay);
      if (mineTab === '全部') return true;
      return f.tabLabel === mineTab;
    });
  }, [mineTab, mineCards]);

  /** Hero 三格统计（原型 `n(s)` = `IPOS.filter(i=>i.st===s).length`） */
  const stats = useMemo(() => {
    /**
     * 原型「我的」模式：冻结金额 = Σ(招股价 × 每手 × 手数)，中签 = 中签且非「未」
     *
     * ⚠️ **2026-11-14 修正** —— 中签数改用**后端 `status === 'won'`**，
     *    旧代码 `x.res && !/未/.test(x.res)` 在 `result` 为 `null`（待中签）时
     *    被写成 `'未中签'` ⇒ 统计口径与分段口径不一致。
     */
    const frozen = myIpos.reduce((a, x) => {
      const i = ipoList.find((p) => p.c === x.c);
      return a + (i ? parseFloat(i.p) * i.lot * x.lots : 0);
    }, 0);
    /**
     * ⭐ **v2.8（2026-11-15）** —— 统计口径与**三态分段**保持一致
     *   （都用 `ipoFlow3()` 归并），避免「分段能筛出、统计对不上」。
     */
    const win = myIpos.filter((x) => x.status === 'won').length;
    const f3 = myIpos.map((x) => ipoFlow3(x.status, x.statusName, x.canPay));
    return {
      可申购: ipoList.filter((i) => i.st === '可申购').length,
      待上市: ipoList.filter((i) => i.st === '待上市').length,
      我的申购: myIpos.length,
      申购总数: myIpos.length,
      冻结金额: frozen.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      中签: win,
      /** 三态计数 */
      申购状态: f3.filter((f) => f.flow === 'subscribe').length,
      认缴状态: f3.filter((f) => f.flow === 'paid').length,
      完成状态: f3.filter((f) => f.flow === 'done').length,
    };
  }, [ipoList, myIpos]);

  /**
   * 白色主题下 `.fhero` 为浅底深字（`#app[data-theme=white] .fhero{color:#1B1F2A}`）
   *
   * ⚠️ 原型字色是 **`#1B1F2A`**（头部墨色），**不是** body 正文色 `--t1`（`#222`）。
   *    实测运行期 `.fhero` 内文本 computed color = `rgb(27, 31, 42)`。
   */
  const light = colors.heroIsLight;
  const fg = light ? '#1B1F2A' : '#FFFFFF';

  /** 涨跌色（`.cl()` 原型用 `var(--up)` / `var(--down)`） */
  const gainColor = (g: string) => (g.trim().startsWith('-') ? down : up);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="新股IPO" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ---------------- `.fhero` ---------------- */}
        <HeroGradient
          style={[
            st.hero,
            {
              /**
               * 白色主题 `#app[data-theme=white] .fhero{ border:1px solid #EEF1F6; box-shadow:var(--sh1),var(--hl) }`
               * 其余主题 `box-shadow:0 10px 24px -8px var(--glow)`（无描边）。
               *
               * ⚠️ 只用 `boxShadow`（不写 legacy `shadow*`，否则 RNW 会追加多余层）。
               */
              borderWidth: light ? 1 : 0,
              borderColor: colors.heroBorder,
              boxShadow: light
                ? cardShadowCss(colors.isDark)
                : glowShadowCss(colors.glow, 10, 24, -8),
            },
          ]}
        >
          {/**
           * `.fhero` 背景 = `var(--grid), var(--hero)`（`index.html` L635）。
           * 白色主题 `--grid` 是黑 3% 网格，其余主题是白 7% 网格。
           */}
          <GridTexture color={light ? '#000000' : '#FFFFFF'} opacity={light ? 0.03 : 0.07} />

          {/**
           * `.ipo-ht` —— 原型 `index.html` L2044：
           *   `<div class="fhero ipo-h"><div class="ipo-ht">
           *      <small>新股中心</small><div class="ipo-sw" id="ipoSw"></div></div>
           *    <b id="ipoTitle"></b><div class="frow3 num" id="ipoStat"></div></div>`
           *
           * ⚠️ 用户需求 18：右上角必须有「申购 / 我的」两个可切换按钮，
           *    点击「我的」进入我的新股页面。
           */}
          <View style={st.ipoHt}>
            {/* `.ipo-ht > small` —— 12px / opacity .75 */}
            <Text
              style={[
                st.heroSmall,
                { color: fg, opacity: 0.75, fontSize: 12 * fontScale, lineHeight: 20 },
              ]}
            >
              新股中心
            </Text>

            {/* `.ipo-sw` —— 原型 `components.css` L983-986 */}
            <View
              style={[
                st.ipoSw,
                {
                  backgroundColor: light ? '#EEF0F4' : 'rgba(0,0,0,0.18)',
                },
              ]}
            >
              {(['申购', '我的'] as IpoMode[]).map((m) => {
                const on = mode === m;
                return (
                  <ScalePressable
                    key={m}
                    onPress={() => setMode(m)}
                    scale={0.96}
                    duration={120}
                    style={[
                      st.ipoSwItem,
                      on && {
                        backgroundColor: light ? colors.ac : '#FFFFFF',
                        opacity: 1,
                        boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        st.ipoSwText,
                        {
                          color: on ? (light ? '#FFFFFF' : '#1B1F2A') : fg,
                          fontSize: 12.5 * fontScale,
                        },
                      ]}
                    >
                      {m}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          </View>

          {/* `.fhero>b` —— 26px / 700 / margin 4px 0 12px（标题随模式切换） */}
          <Text style={[st.heroTitle, { color: fg, fontSize: 26 * fontScale }]}>
            {mode === '申购' ? 'A股 · 港股 新股一站申购' : '我的新股'}
          </Text>

          {/* `.frow3.num` —— grid 3列 / gap 8px / 13.5px / 600 / letter-spacing .2px */}
          <View style={st.frow3}>
            {(
              mode === '申购'
                ? [
                    { label: '可申购', value: String(stats.可申购) },
                    { label: '待上市', value: String(stats.待上市) },
                    { label: '我的申购', value: String(stats.我的申购) },
                  ]
                : [
                    { label: '申购状态', value: String(stats.申购状态) },
                    { label: '认缴状态', value: String(stats.认缴状态) },
                    { label: '完成状态', value: String(stats.完成状态) },
                  ]
            ).map((it) => (
              <View key={it.label} style={st.frow3Item}>
                {/* `.frow3 small` —— 11px / 400 / opacity .7 / margin-bottom 2px */}
                <Text style={[st.frow3Label, { color: fg, opacity: 0.7, fontSize: 11 * fontScale }]}>
                  {it.label}
                </Text>
                <Text
                  style={[
                    st.frow3Value,
                    { color: fg, fontSize: 13.5 * fontScale, fontWeight: '600' },
                    NUM_TEXT_STYLE,
                  ]}
                >
                  {it.value}
                </Text>
              </View>
            ))}
          </View>
        </HeroGradient>

        {/* ---------------- `.seg` ---------------- */}
        {mode === '申购' ? (
          <SegRow
            options={SUB_TABS.map((t) => ({ label: t, value: t }))}
            value={subTab}
            onChange={setSubTab}
          />
        ) : (
          <SegRow
            options={MINE_TABS.map((t) => ({ label: t, value: t }))}
            value={mineTab}
            onChange={setMineTab}
          />
        )}

        {/* ---------------- `#ipoBody` ---------------- */}
        {mode === '我的' ? (
          mineList.length === 0 ? (
            /* 原型 `'<div class="empty">暂无数据</div>'` */
            <View style={st.empty}>
              <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale }}>暂无数据</Text>
            </View>
          ) : (
            /**
             * ⚠️ **2026-11-14** —— 「我的」模式的卡片结构对齐原型 `myTab`
             *   （`20261102.html` L2052-2055）：
             *   `.ih`（名称 + 市场徽标 + 代码 + **状态徽标**）
             *   → `.kv4`（申购手数 / 申购方式 / 申购金额 / 上市日）
             *   → `.kvr`（中签结果 / 认缴状态）
             *   → 按钮（待中签 → 查询中签）
             */
            mineList.map((c) => {
            const m = c.mine;
            /**
             * 状态徽标文案（原型 `.ipo-st ipo-{w|ok|no}`）：
             *   - `pending` → 待中签（w）
             *   - `won`    → 已中签（ok）
             *   - `lost`   → 未中签（no）
             *   - `won` + 未上市 → **待认缴**（w，用户需求新增）
             *   - `won` + 已上市 → **已认缴**（ok，用户需求新增）
             *
             * ⭐ **v2.8（2026-11-14）** —— 后端 `statusName` 已是**完整准确**的中文文案
             *   （「已认购待审核」/「已中签待认缴」/「已认缴待上市」/「已撤销」…），
             *   ⇒ **优先用后端文案**，避免前端映射漏掉 `rejected`/`forfeit`/
             *   `cancelled`/`paid` 等新状态。
             */
            const stText = toSubWord(
              m.statusName ??
                (m.status === 'forfeit'
                  ? '逾期未认缴'
                  : m.payState === 'unpaid'
                    ? '待认缴'
                    : m.payState === 'paid'
                      ? '已认缴'
                      : m.status === 'won'
                        ? '已中签'
                        : m.status === 'lost'
                          ? '未中签'
                          : '待中签'),
            );
            /**
             * ⭐ **v2.8（2026-11-15）** —— 三态徽标。
             *
             * 后端 `statusName` 已是**完整准确**的中文文案
             * （「已认购待审核」/「已中签待认缴」/「已认缴待上市」/「已撤销」…）
             * ⇒ **优先用后端文案**，避免前端映射漏掉 `rejected`/`forfeit`/
             *   `cancelled`/`paid` 等新状态。
             *
             * 色调由**统一三态模型** `ipoFlow3()` 给出：
             *   - `w`（进行中）—— 申购状态 / 中签待认缴
             *   - `ok`（成功）—— 已认缴 / 已上市
             *   - `no`（失败）—— 未中签 / 认购无效 / 逾期未认缴 / 已撤销
             */
            const f3 = ipoFlow3(m.status, m.statusName, m.canPay);
            const stTone = f3.tone;
            const stColor =
              stTone === 'ok' ? up : stTone === 'no' ? down : colors.ac;
            const stBg =
              stTone === 'ok'
                ? upLight
                : stTone === 'no'
                  ? downLight
                  : colors.tint;
            return (
              <FCard padded key={c.code}>
                {/* `.ih` */}
                <View style={st.ih}>
                  <Text style={[st.ihName, { color: colors.t1, fontSize: 15 * fontScale }]}>{c.name}</Text>
                  <Text style={[st.mk, { backgroundColor: MK_COLOR[c.market], fontSize: 10 * fontScale }]}>
                    {c.market}
                  </Text>
                  <Text style={[st.ihCode, { color: '#98A1B2', fontSize: 11 * fontScale }]}>{c.code}</Text>
                  <Text style={[st.ihStatus, { color: stColor, backgroundColor: stBg, fontSize: 11 * fontScale }]}>
                    {stText}
                  </Text>
                </View>

                {/* `.kv4.num` —— 申购手数 / 申购方式 / 申购金额 / 上市日 */}
                <View style={[st.kv4, { marginBottom: 4 }]}>
                  {(
                    [
                      { label: '申购手数', value: `${m.lots}手` },
                      { label: '申购方式', value: m.way },
                      {
                        label: '申购金额',
                        value: c.amount
                          ? c.amount.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })
                          : '--',
                      },
                      { label: '上市日', value: c.listDate },
                    ] as const
                  ).map((kv) => (
                    <View key={kv.label} style={st.kv4Item}>
                      <Text style={[st.kv4Label, { color: '#98A1B2', fontSize: 10.5 * fontScale }]}>
                        {kv.label}
                      </Text>
                      <Text
                        style={[
                          st.kv4Value,
                          { color: colors.t1, fontSize: 13 * fontScale, fontWeight: '600' },
                          NUM_TEXT_STYLE,
                        ]}
                      >
                        {kv.value}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* ---------------- `.kvr` 三态明细 ---------------- */}
                {/**
                 * ⭐ **v2.8（2026-11-15）** —— 按**三态**展示明细行。
                 *
                 * - **申购状态** —— 显示「认购状态」（待公布中签 / 未中签 / 认购无效 …）
                 * - **认缴状态** —— 显示「中签结果」+「认缴状态」+「获配信息」
                 * - **完成状态** —— 显示「中签结果」+「认缴状态」+ 上市日
                 *
                 * ⭐ **2026-11-15 用户修正** —— 「认缴状态」是**多档**的
                 *   （待认缴 / 认缴中 / 已认缴 / 逾期未认缴）⇒ 直接用
                 *   `f3.payState` / `f3.payText`，不再压成二元。
                 */}
                {f3.flow === 'subscribe' ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>申购状态</Text>
                    <Text style={[st.kvrValue, { color: colors.t1, fontSize: 12.5 * fontScale }]}>
                      {m.status === 'pending' ? '待公布中签' : stText}
                    </Text>
                  </View>
                ) : null}

                {f3.flow !== 'subscribe' &&
                (m.status === 'won' ||
                  m.status === 'lost' ||
                  m.status === 'forfeit' ||
                  m.status === 'paid' ||
                  m.status === 'listed') ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>中签结果</Text>
                    <Text
                      style={[
                        st.kvrValue,
                        {
                          color:
                            m.status === 'won' ||
                            m.status === 'paid' ||
                            m.status === 'listed'
                              ? up
                              : down,
                          fontSize: 12.5 * fontScale,
                        },
                        NUM_TEXT_STYLE,
                      ]}
                    >
                      {m.status === 'won' ||
                      m.status === 'paid' ||
                      m.status === 'listed' ||
                      m.status === 'forfeit'
                        ? '已中签'
                        : '未中签'}
                    </Text>
                  </View>
                ) : null}

                {/**
                 * 「认缴状态」行 —— **认缴状态 / 完成状态**两态都要显示。
                 *
                 * ⭐ **2026-11-15** —— 文案取 `f3.payText`（多档细分）：
                 *   待认缴 / 认缴中 / 已认缴 / 逾期未认缴。
                 *   色调：`已认缴` 绿、`逾期未认缴` 红、其余橙。
                 */}
                {f3.flow === 'paid' || f3.flow === 'done' ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>认缴状态</Text>
                    <Text
                      style={[
                        st.kvrValue,
                        {
                          color:
                            f3.payState === 'paid'
                              ? up
                              : f3.payState === 'forfeit'
                                ? down
                                : colors.ac,
                          fontSize: 12.5 * fontScale,
                        },
                      ]}
                    >
                      {f3.payText || '待认缴'}
                    </Text>
                  </View>
                ) : null}

                {/* 「获配信息」行 —— 中签后才有 */}
                {f3.flow !== 'subscribe' && m.allotShares ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>获配</Text>
                    <Text
                      style={[
                        st.kvrValue,
                        { color: colors.t1, fontSize: 12.5 * fontScale },
                        NUM_TEXT_STYLE,
                      ]}
                    >
                      {m.allotShares.toLocaleString('en-US')} 股
                      {m.allotAmount
                        ? ` · ${m.allotAmount.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        : ''}
                    </Text>
                  </View>
                ) : null}

                {/* ---------------- 按钮区 ---------------- */}
                {/**
                 * ⭐ **2026-11-15 用户需求** —— **「认购不可撤销」**。
                 *
                 * 实测依据：
                 * - `POST /ipo/cancel` —— **HTTP 500**
                 *   （后端 `part_ipo_order` 缺 `update_time` 字段 ⇒ 必现 500）
                 * - 配售侧 `POST /config/placements/{code}/unsubscribe` ——
                 *   已中签/已认缴时返回 `42203 该申购已进入审核流程，无法撤销`
                 *
                 * ⇒ 前端**一律不提供「撤销认购」入口**，只保留「查询中签」。
                 */}
                {m.status === 'pending' ? (
                  <GradientButton
                    label="查询中签"
                    onPress={() => {
                      refreshMyIpo();
                      setMode('我的');
                    }}
                    style={st.cardBtn}
                  />
                ) : null}

                {/* ⭐ **v2.8** —— 「立即认缴」按钮（`POST /ipo/pay`） */}
                {m.canPay ? (
                  <GradientButton
                    label={
                      m.allotAmount
                        ? `立即认缴 ${m.allotAmount.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        : '立即认缴'
                    }
                    onPress={() => {
                      void paySubscription(m.dbId);
                    }}
                    style={st.cardBtn}
                  />
                ) : null}

                {/* ⭐ **v2.8** —— 认缴截止时间提示 */}
                {m.canPay && m.payDeadline ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>
                      认缴截止
                    </Text>
                    <Text style={[st.kvrValue, { color: colors.t1, fontSize: 12.5 * fontScale }]}>
                      {new Date(m.payDeadline).toLocaleString('zh-CN', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </View>
                ) : null}
              </FCard>
            );
            })
          )
        ) : subList.length === 0 ? (
          /* 原型 `'<div class="empty">暂无数据</div>'` */
          <View style={st.empty}>
            <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale }}>暂无数据</Text>
          </View>
        ) : (
          subList.map((ipo) => {
            const mine = myIpos.find((x) => x.c === ipo.c);
            /**
             * 卡片内是否存在 `.kvr` 行（超购倍数 / 首日表现 / 我的认购）。
             *
             * ⚠️ CSS 外边距合并：
             *   `.kv4{ margin:10px 0 4px }` → `.kvr{ padding:7px 0 }`（无 margin）
             *   → 间距 = 4px（kvr 无 margin，只有 kv4 的 4px 生效）。
             *   而 `.kvr` 之后若接 `.fbtn{ margin-top:12px }` → 间距 = 12px。
             *
             * 故：`.kv4` 的 marginBottom 只在「后面没有 .kvr」时归 0（把 12px 让给 .fbtn）。
             */
            const hasKvr =
              ipo.st !== '可申购' || Boolean(ipo.gain) || Boolean(mine);
            return (
              <FCard padded key={ipo.c}>
                {/* `.ih` */}
                <View style={st.ih}>
                  <Text style={[st.ihName, { color: colors.t1, fontSize: 15 * fontScale }]}>{ipo.n}</Text>
                  <Text style={[st.mk, { backgroundColor: MK_COLOR[ipo.m], fontSize: 10 * fontScale }]}>
                    {ipo.m}
                  </Text>
                  <Text style={[st.ihCode, { color: '#98A1B2', fontSize: 11 * fontScale }]}>{ipo.c}</Text>
                  <Text style={[st.ihStatus, { color: colors.ac, backgroundColor: colors.tint, fontSize: 11 * fontScale }]}>
                    {ipo.stText ?? ipo.st}
                  </Text>
                </View>

                {/* `.kv4.num` */}
                <View style={[st.kv4, hasKvr && { marginBottom: 4 }]}>
                  {(
                    [
                      { label: '招股价', value: ipo.p },
                      { label: '每手', value: `${ipo.lot}股` },
                      { label: '入场费', value: ipo.fee },
                      { label: ipo.st === '可申购' ? '截止' : '上市日', value: ipo.st === '可申购' ? ipo.end : ipo.list },
                    ] as const
                  ).map((kv) => (
                    <View key={kv.label} style={st.kv4Item}>
                      <Text style={[st.kv4Label, { color: '#98A1B2', fontSize: 10.5 * fontScale }]}>
                        {kv.label}
                      </Text>
                      <Text
                        style={[
                          st.kv4Value,
                          { color: colors.t1, fontSize: 13 * fontScale, fontWeight: '600' },
                          NUM_TEXT_STYLE,
                        ]}
                      >
                        {kv.value}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* 非「可申购」状态 → `.kvr` 超购倍数 */}
                {ipo.st !== '可申购' ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>超购倍数</Text>
                    <Text style={[st.kvrValue, { color: colors.t1, fontSize: 12.5 * fontScale }]}>{ipo.x}</Text>
                  </View>
                ) : null}

                {/* `.kvr` 首日表现 */}
                {ipo.gain ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>首日表现</Text>
                    <Text
                      style={[
                        st.kvrValue,
                        { color: gainColor(ipo.gain), fontSize: 12.5 * fontScale },
                        NUM_TEXT_STYLE,
                      ]}
                    >
                      {ipo.gain}
                    </Text>
                  </View>
                ) : null}

                {/* `.kvr` 我的申购 */}
                {mine ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>我的申购</Text>
                    <Text style={[st.kvrValue, { color: colors.t1, fontSize: 12.5 * fontScale }]}>
                      {mine.lots}手 · {mine.way} · {mine.res ?? '待公布中签'}
                    </Text>
                  </View>
                ) : null}

                {/* 按钮：我的申购且**待中签** → `.fbtn.ghost` 查询中签；可申购 → `.fbtn` 立即申购 */}
                {mine ? (
                  /**
                   * ⚠️ **2026-11-14 P1-7 修复** —— 判定条件由 `mine.res` 改为
                   *   **`mine.status === 'pending'`**。
                   *
                   * 之前用 `mine.res`（中签结果文案）判空：
                   *   后端 `result` 为 `null` 时被映射成 `'未中签'`（**非空字符串**）
                   *   ⇒ `mine.res` 恒为真 ⇒ **「查询中签」按钮永远不显示**
                   *   ⇒ 用户想刷新中签结果**没有入口**。
                   *
                   * ⇒ 现在与「我的」模式统一用后端 `status` 原始值判定
                   *   （`pending` = 待中签）。
                   */
                  mine.status === 'pending' ? (
                  <GradientButton
                    label="查询中签"
                    ghost
                    /**
                     * ⭐ **2026-11-14** —— 单独一个 ghost 按钮时给**浅底**
                     *   （`colors.tint`）⇒ 不再是「白底上只有一圈线」的裸按钮。
                     */
                    ghostBg={colors.tint}
                    onPress={() => {
                      /**
                       * ⚠️ **后端接入** —— 重新拉取 `GET /ipo/my` 拿真实中签结果。
                       */
                      refreshMyIpo();
                      setMode('我的');
                    }}
                    style={st.cardBtn}
                  />
                  ) : null
                ) : ipo.st === '可申购' ? (
                  /**
                   * ⭐ **v2.8（2026-11-14）** —— 以**后端 `canSub`** 为准。
                   *
                   * 之前前端只看 `ipo.st === '可认购'`（即后端 `status` 文案），
                   *   但已截止的标的 `status` 仍是 `可认购` ⇒ 按钮仍可点 ⇒
                   *   用户点了才被后端拒绝（体验差）。
                   * ⇒ 现在 `canSub === false` 时**直接禁用**并给出原因。
                   */
                  ipo.canSub === false ? (
                    <GradientButton label="已截止" disabled style={st.cardBtn} />
                  ) : (
                  <GradientButton
                    /**
                     * ⚠️ **2026-11-14 用户需求** —— 按钮文案由「立即认购」改为
                     *    **「立即申购」**（原型 `20261102.html` L2062 亦为 `立即申购`）。
                     */
                    label="立即申购"
                    onPress={() => {
                      /** 原型 `ipoSub(c)` 开头：`if(!needAcct())return;` */
                      guardAccount(() => {
                        /**
                         * ⚠️ 交易权限校验 —— 用户需求：
                         *   **港股 / 美股新股申购需先开通该市场交易权限**
                         *   （说明页第 5 条）。
                         */
                        guardTradePerm(ipo.m, () => {
                          setLots('1');
                          setSubscribing(ipo);
                        });
                      });
                    }}
                    style={st.cardBtn}
                  />
                  )
                ) : null}
              </FCard>
            );
          })
        )}
      </ScrollView>

      {/* ---------------- 申购弹层（原型 `ipoSub`） ---------------- */}
      {subscribing ? (
        <Sheet
          visible
          onClose={() => setSubscribing(null)}
          title={`申购 ${subscribing.n}`}
        >
          {/* 原型 `<div class="sub2">招股价 ${i.p} · 每手 ${i.lot} 股 · 入场费 ${i.fee}</div>` */}
          <Text style={[st.sheetSub, { color: colors.t3, fontSize: 13 * fontScale }]}>
            招股价 {subscribing.p} · 每手 {subscribing.lot} 股 · 入场费 {subscribing.fee}
          </Text>

          {/* `.fq > span` —— 13px / #677085 / display block / margin-bottom 8px */}
          <Text style={[st.fqLabel, { color: '#677085', fontSize: 13 * fontScale }]}>申购手数</Text>
          <View style={st.opts}>
            {LOTS_OPTIONS.map((l) => (
              <Chip key={l} label={l} active={lots === l} onPress={() => setLots(l)} />
            ))}
          </View>

          {/**
           * ⚠️ 用户需求 6：**新股只能现金申购，融资认购按钮删除**
           * —— 原型这里是一个 `.opts` 分段（现金认购 / 融资认购(10倍)），
           *    现改为**只读的说明文字**，不再提供切换入口（也没有可点的胶囊）。
           */}
          <Text style={[st.fqLabel, { color: '#677085', fontSize: 13 * fontScale }]}>申购方式</Text>
          <Text style={[st.wayText, { color: colors.t1, fontSize: 14 * fontScale }]}>{WAY}</Text>

          {/**
           * 原型 `<button class="pbtn" style="margin:20px 0 0;width:100%">确认认购</button>`
           *
           * ⚠️ 用户需求 18：之前这里用的是 `HeroGradient`（`--hero` 渐变），
           *    而 **纯白主题的 `--hero` 是纯白**（`linear-gradient(160deg,#FFFFFF,#F6F7F9 60%,#EDF0F4)`）
           *    → 白底 + 白字，按钮完全看不见（浅灰主题则是深灰渐变，与原型不一致）。
           *
           *    原型 `.pbtn{ background:var(--acg) }` = **强调色水平渐变**
           *    （`--acg: linear-gradient(90deg,var(--ac),var(--ac2))`），
           *    纯白主题 `--ac:#1F2633 / --ac2:#7D8799` → 深色渐变 + 白字，清晰可见。
           */}
          <ShiftPressable
            onPress={() => {
              /**
               * ⚠️ **后端接入** —— 新股认购（`POST /ipo/subscribe`）。
               *
               * 后端返回成功 ⇒ 写入本地记录并跳到「我的」模式；
               * 失败 ⇒ 提示后端错误文案（不写本地记录）。
               *
               * ⚠️ 审计模式跳过远端，直接走本地逻辑。
               */
              const doSubscribe = async () => {
                if (subscribing) {
                  if (!isAuditMode()) {
                    try {
                      await api.content.subscribeIpo(
                        subscribing.c,
                        Number(lots) || 1,
                      );
                    } catch (e) {
                      const msg =
                        e instanceof api.ApiError ? e.message : '申购失败，请稍后重试';
                      showToast(msg);
                      return;
                    }
                  }
                  /** 原型 `ipoDo(c)`：写入认购记录 → 跳到「我的」模式 */
                  setLocalMy((prev) => [
                    ...prev,
                    {
                      c: subscribing.c,
                      lots: Number(lots) || 1,
                      way,
                      /**
                       * ⚠️ **2026-11-14** —— 新建记录标为**待中签**（后端 `IpoOrder.status`
                       *   初始值就是 `pending`），否则「待中签」分段筛不出本地新增的记录。
                       */
                      status: 'pending',
                    },
                  ]);
                }
                setMyTick((n) => n + 1);
                setSubscribing(null);
                setMode('我的');
                setMineTab('全部');
              };
              void doSubscribe();
            }}
            style={st.confirmWrap}
          >
            {/**
             * ⚠️【需求 18】认购按钮配色 —— 必须**固定橙色渐变**，不能用 `colors.ac`。
             *
             * 原型 `20261102.html` L316：
             * ```css
             * .pbtn{display:block;margin:24px 16px;height:48px;width:calc(100% - 32px);
             *   border-radius:24px;background:linear-gradient(90deg,#FF8A2A,#FF6400);
             *   color:#fff;font-size:17px}
             * ```
             * ⇒ 原型用的是**固定橙**（`#FF8A2A → #FF6400`），**不随主题变化**。
             *
             * ❌ 旧实现用 `AccentGradient`（= `colors.ac → colors.ac2`），
             *    而 RN 主题 token 里：
             *      white    ac=#1F2633（近黑） ac2=#7D8799（浅灰）
             *      gray     ac=#3E4757        ac2=#8E99AB
             *      platinum ac=#9C7F4E        ac2=#D8C292
             *    ⇒ 渐变变成「深灰→浅灰」+ 白字，在 white / gray / platinum 的白色卡片上
             *      **几乎不可见**（这正是用户反馈的问题）。
             *
             * ✅ 现在改为与原型一致的固定橙渐变，并加 glow 阴影
             *    （原型 `.fbtn` L671：`box-shadow:0 6px 14px var(--glow)`），
             *    保证三个浅色主题下都有足够对比度。
             */}
            <LinearGradient
              colors={['#FF8A2A', '#FF6400']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[
                st.confirmBtn,
                /**
                 * ⚠️ RNW 的 `boxShadow` 接受**字符串**（`shadowCss()` 的输出），
                 *    必须放在样式**对象**里（不能作为数组独立项）。
                 *    原型 `.fbtn` L671：`box-shadow:0 6px 14px var(--glow)`。
                 */
                { boxShadow: glowShadowCss(colors.glow, 6, 14) },
              ]}
            >
              <Text style={[st.confirmText, { fontSize: 15.5 * fontScale }]}>确认申购</Text>
            </LinearGradient>
          </ShiftPressable>
        </Sheet>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },

  /* ---------------- `.fhero` ---------------- */
  hero: {
    marginHorizontal: 12,
    marginTop: 12,
    borderRadius: 16,
    padding: 16,
    overflow: 'hidden',
    /**
     * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影由调用方注入 `boxShadow`。
     */
  },
  /** `.fhero>small{opacity:.75;font-size:12px}` */
  heroSmall: { fontWeight: '400' },
  /** `.ipo-ht{display:flex;justify-content:space-between;align-items:center}` */
  ipoHt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  /**
   * `.ipo-sw{display:flex;padding:3px;border-radius:12px;background:rgba(0,0,0,.18);
   *         box-shadow:inset 0 1px 3px rgba(0,0,0,.25),inset 0 -1px 0 rgba(255,255,255,.12)}`
   */
  ipoSw: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    overflow: 'hidden',
  },
  /** `.ipo-sw span{min-width:72px;text-align:center;padding:6px 0;border-radius:9px;font-size:12.5px;font-weight:600;opacity:.85}` */
  ipoSwItem: {
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 9,
    opacity: 0.85,
  },
  ipoSwText: { fontWeight: '600', textAlign: 'center' },
  /** `.fhero>b{display:block;font-size:26px;margin:4px 0 12px;font-weight:700}` */
  heroTitle: { marginTop: 4, marginBottom: 12, fontWeight: '700' },
  /** `.frow3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:13.5px;font-weight:600}` */
  frow3: { flexDirection: 'row', gap: 8 },
  frow3Item: { flex: 1 },
  /**
   * `.frow3 small{display:block;opacity:.7;font-size:11px;font-weight:400;margin-bottom:2px}`
   *
   * ⚠️ `letter-spacing: .2px` 来自 `.frow3`（`样式/components.css` L630），
   *    CSS 中会被 `small` 继承；RN 不继承 → 必须显式写上。
   */
  frow3Label: { marginBottom: 2, fontWeight: '400', letterSpacing: 0.2 },
  frow3Value: {},

  /* ---------------- `.ih` ---------------- */
  /** `.ih{display:flex;align-items:center;gap:6px}` */
  ih: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** `.ih b{font-size:15px}` */
  ihName: { fontWeight: '700' },
  /** `.mk{font-size:10px;line-height:14px;padding:0 3px;border-radius:2px;color:#fff;font-weight:600}` */
  mk: {
    color: '#FFFFFF',
    fontWeight: '600',
    lineHeight: 14,
    paddingHorizontal: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  /** `.ih small{color:#98A1B2;font-size:11px}` */
  ihCode: {},
  /** `.ih em{margin-left:auto;font-style:normal;font-size:11px;color:var(--ac);background:var(--tint);padding:2px 8px;border-radius:10px;white-space:nowrap}` */
  ihStatus: {
    marginLeft: 'auto',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },

  /* ---------------- `.kv4` ---------------- */
  /** `.kv4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:13px;font-weight:600;margin:10px 0 4px}` */
  /**
   * `.kv4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:13px;font-weight:600;margin:10px 0 4px}`
   *
   * ⚠️ **外边距合并**（原型 `margin:10px 0 4px`）：
   *   - 上：与前一个兄弟 `.ih`（margin-bottom 0）合并 → 实际 10px（`marginTop:10` 保留）
   *   - 下：与后一个兄弟 `.fbtn`（margin-top 12）合并 → 实际 **12px**
   *     → CSS 是 `max(4, 12) = 12`，RN 若相加会得到 16px（每卡多 4px）。
   *   故这里把 `marginBottom` 归 0，把合并结果 12 交给 `.fbtn` 的 `marginTop`。
   */
  kv4: { flexDirection: 'row', gap: 6, marginTop: 10, marginBottom: 0 },
  kv4Item: { flex: 1 },
  /** `.kv4 small{display:block;font-size:10.5px;color:#98A1B2;font-weight:400;margin-bottom:2px}` */
  kv4Label: { marginBottom: 2, fontWeight: '400', letterSpacing: 0.2 },
  kv4Value: {},

  /* ---------------- `.kvr` ---------------- */
  /** `.kvr{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12.5px}` */
  kvr: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 7 },
  /** `.kvr>b{font-weight:400;color:#98A1B2;flex:none}` */
  kvrLabel: { fontWeight: '400' },
  /** `.kvr>span{text-align:right}` */
  kvrValue: { textAlign: 'right' },

  /** `.fbtn{margin-top:12px}` */
  cardBtn: { marginTop: 12 },

  /* ---------------- `.empty` ---------------- */
  /** `.empty{text-align:center;padding:44px 0 60px;color:#999;font-size:13.5px}` */
  empty: { alignItems: 'center', paddingTop: 44, paddingBottom: 60 },

  /* ---------------- 申购弹层 ---------------- */
  /** `.sheet .sub2{font-size:13px;color:#999;text-align:center;margin:0 0 18px}` */
  sheetSub: { textAlign: 'center', marginBottom: 18 },
  /** `.fq>span{font-size:13px;color:#677085;display:block;margin-bottom:8px}` */
  fqLabel: { marginBottom: 8 },
  /** ⚠️ 用户需求 6：认购方式改为只读文本（现金认购），不再是可点胶囊 */
  wayText: { marginBottom: 16 },
  /** `.opts{display:flex;flex-wrap:wrap;gap:8px}` */
  opts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  /** `<button class="pbtn" style="margin:20px 0 0;width:100%">` */
  confirmWrap: { marginTop: 20 },
  confirmBtn: { height: 44, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  /** `.pbtn{font-size:15.5px;color:#fff}` —— 文字必须居中 */
  confirmText: { color: '#FFFFFF', fontSize: 15.5, textAlign: 'center' },
});
