/**
 * 财报日历 —— 1:1 对应原型 `index.html` 的 `F.财报中心` / `erDay` / `erRemind`
 *
 * 原型（L1802-1806）：
 * ```js
 * const ERN=[{d:0,n:'谷歌A',k:'GOOGL',t:'盘后',eps:'2.31',rev:'+24.92%'}, …];
 * F.财报中心=()=>{fpage('财报日历',`<div class="dstrip" id="erD"></div><div id="erBody"></div>`);erDay(0)};
 * function erDay(i){
 *   const d0=Date.now();
 *   fill('erD',[...Array(7)].map((_,j)=>{const d=new Date(d0+j*864e5);
 *     return `<span class="${j===i?'on':''}" onclick="erDay(${j})">
 *       <small>${j?'周'+'日一二三四五六'[d.getDay()]:'今天'}</small>
 *       <b>${d.getDate()}</b>
 *       <i>${ERN.filter(e=>e.d===j).length||''}</i></span>`}).join(''));
 *   const L=ERN.filter(e=>e.d===i);
 *   fill('erBody',L.length
 *     ? `<div class="fcard">${L.map(e=>{const on=fsArr('er').includes(e.n);
 *       return `<div class="frow" ${e.k?`onclick="openDetail('${e.k}')"`:''}>
 *         <div class="nm"><b>${e.n}</b><small>${e.t}发布 · 预估EPS ${e.eps}</small></div>
 *         <div class="fr"><small>预估营收</small>${cl(1,e.rev)}</div>
 *         <i class="mini ${on?'off':''}" onclick="event.stopPropagation();erRemind('${e.n}',${i})">${on?'已提醒':'提醒'}</i>
 *       </div>`}).join('')}</div>`
 *     : '<div class="empty">当日暂无财报</div>')
 * }
 * ```
 *
 * ⚠️ **`.dstrip` 在 `.fbody`（可滚动区）内** → RN 侧必须放进 `ScrollView`。
 * ⚠️ **`.dstrip span` 无描边** —— 立体感只来自 `box-shadow: var(--sh1)`。
 * ⚠️ **`.dstrip i` 是绝对定位在右上角的小数字**（9px / `--ac`），**不是带底板的角标**。
 * ⚠️ **`.mini.off`** = `border-color:#ddd; color:#aaa`（硬编码，不是 `--line` / `--t3`）。
 * ⚠️ **预估营收是 `<b class="u">`**（`cl(1, …)`）→ 700 字重 + 涨跌色。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss, glowShadowCss, shadowCss, sh1Layers } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { ScalePressable, ShiftPressable } from '../components/press';
import { useToast } from '../components/toast';
import { type EarningsCalItem } from '../data/features';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiEarnings } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function EarningsCalendarScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  /**
   * ⚠️ **后端接入（1111 新增）** —— 财报提醒改为**持久化到后端**   * （`GET/POST/PUT/DELETE /user/earnings-remind`）。
   *
   * ⚠️ 之前是纯本地 `reminded` 数组 ⇒ 重启丢失。
   *
   * ⚠️ 后端以**标的代码 `code`** 为键（如 `AAPL` / `00700`），
   *   而原型 `fsArr('er')` 存的是**名称** ⇒ 这里按 `code` 匹配。
   */
  const [reminded, setReminded] = useState<string[]>([]);
  /** ⚠️ **后端接入** —— 提醒 ID（用于开关 / 删除） */
  const [remindMap, setRemindMap] = useState<Record<string, string>>({});
  /** ⚠️ **后端接入** —— 提交中 */
  const [remindBusy, setRemindBusy] = useState(false);

  /**
   * ⚠️ **后端接入** —— 财报日历（`GET /news/earnings-calendar`）。
   *
   * ⚠️⚠️ **2026-11-29** —— 后端现在**真的支持美股 + 港股**了
   *   （Yahoo `v7/finance/quote`，实测美股 187 条 / 港股也有数据）
   *   ⇒ 这里**同时拉 US + HK** 并合并（按日期排序）。
   *
   * ⚠️ **日期口径**：美股 = ET（美东），港股 = HKT（香港）⇒
   *   两条数据各自的 `date` 已经是**本地日期**，直接排序即可。
   *
   * 后端结构：`{dayOffset, date, name, code, slot, eps, rev}`
   */
  const [remoteCal, setRemoteCal] = useState<ApiEarnings[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    Promise.all([
      api.content.fetchEarningsCalendar('US').catch(() => []),
      api.content.fetchEarningsCalendar('HK').catch(() => []),
    ]).then(([us, hk]) => {
      if (!alive) return;
      const merged = [...(us ?? []), ...(hk ?? [])].sort(
        (a, b) => (a.date ?? '').localeCompare(b.date ?? ''),
      );
      setRemoteCal(merged);
    });
    return () => {
      alive = false;
    };
  }, []);

  /** 后端数据 → 前端 `EarningsCalItem`（`slot` 归一为「盘前 / 盘后」） */
  const calendar = useMemo<EarningsCalItem[]>(() => {
    // ⚠️ 纯后端（2026-11-12）：不再回退静态 EARNINGS_CAL
    return remoteCal.map((e) => ({
      dayOffset: e.dayOffset ?? 0,
      name: e.name,
      code: e.code || undefined,
      slot: /pre|前/i.test(e.slot) ? '盘前' : '盘后',
      eps: e.eps ?? '',
      rev: e.rev ?? '',
    }));
  }, [remoteCal]);

  /**
   * ⚠️ **后端接入（1111 新增）** —— 拉取已设置的财报提醒。
   *
   * 后端返回 `{ list: [...] }`，每项含 `id` / `code` / `enabled`。
   * ⇒ 前端按 `code` 建索引：`reminded` 存**已开启**的 code，`remindMap` 存 id。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.user
      .fetchEarningsReminders()
      .then((list) => {
        if (!alive) return;
        const map: Record<string, string> = {};
        const on: string[] = [];
        (list ?? []).forEach((r) => {
          if (!r?.code) return;
          map[r.code] = r.id;
          if (r.enabled) on.push(r.code);
        });
        setRemindMap(map);
        setReminded(on);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️⚠️ **2026-11-29 改造 —— 日期条改为「按真实数据跨度」生成**。
   *
   * ## 为什么
   *
   * 原来**固定 7 天**（原型 `index.html` 的 `[...Array(7)]`）⇒ 只能看到
   * 「今天起一周内」的财报。
   *
   * 但现在后端接的是 **Yahoo 真实财报日**（实测 `dayOffset` 跨度 **3 ~ 60+ 天**）
   * ⇒ 固定 7 天 ⇒ **97% 的数据永远看不到**（用户点进「财报日历」只看到 1~2 条）。
   *
   * ## 现在的做法
   *
   * - 天数 = `max(7, 数据里最大 dayOffset + 1)`，上限 **30 天**（防止过长）
   * - 日期条**横向可滚动**（`ScrollView horizontal`），每格固定宽度
   *   ⇒ 7 天时的观感与原型一致，超过 7 天可滑动查看
   * - 默认选中**最近一条财报所在的天**（而不是永远「今天」）
   */
  const days = useMemo(() => {
    const maxOffset = calendar.reduce((mx, e) => Math.max(mx, e.dayOffset), 0);
    const span = Math.min(Math.max(7, maxOffset + 1), 30);
    const base = new Date();
    return Array.from({ length: span }).map((_, j) => {
      const d = new Date(base.getTime() + j * 86400000);
      return {
        index: j,
        label: j === 0 ? '今天' : `周${'日一二三四五六'[d.getDay()]}`,
        date: d.getDate(),
        count: calendar.filter((e) => e.dayOffset === j).length,
      };
    });
  }, [calendar]);

  /**
   * ⚠️ **默认选中「最近一条财报的那天」** —— 否则默认「今天」大概率是空的。
   *
   * ⚠️ 用「派生默认值」而不是 `useEffect + setState` ⇒
   *   避免 `react-hooks/set-state-in-effect` lint 错误 + 少一次重渲染。
   *
   * `dayOverride = null` ⇒ 用派生的默认值；用户点过 ⇒ 用用户选的。
   */
  const [dayOverride, setDayOverride] = useState<number | null>(null);
  const defaultDay = useMemo(() => {
    if (!calendar.length) return 0;
    return calendar.reduce((mn, e) => Math.min(mn, e.dayOffset), 999);
  }, [calendar]);
  const day = dayOverride ?? (defaultDay < 999 ? defaultDay : 0);
  const setDay = setDayOverride;

  const list = calendar.filter((e) => e.dayOffset === day);

  /**
   * 切换财报提醒 —— ⚠️ **后端接入（1111 新增）**。
   *
   * | 当前状态 | 动作 | 接口 |
   * |---|---|---|
   * | 未设置 | 设置提醒 | `POST /user/earnings-remind` |
   * | 已设置 | 取消提醒 | `DELETE /user/earnings-remind/{rid}` |
   *
   * ⚠️ 后端以**标的代码**为键 ⇒ 静态兜底数据（无 `code`）无法设置提醒，
   *   此时提示用户而非静默失败。
   */
  const toggleRemind = async (item: EarningsCalItem) => {
    if (remindBusy) return;
    const code = item.code;
    if (!code) {
      showToast('该标的暂不支持财报提醒');
      return;
    }
    setRemindBusy(true);
    try {
      const rid = remindMap[code];
      if (!rid) {
        const r = await api.user.addEarningsReminder(code, '', 30);
        const newId = r?.remind?.id;
        if (newId) setRemindMap((prev) => ({ ...prev, [code]: newId }));
        setReminded((prev) => (prev.includes(code) ? prev : [...prev, code]));
        showToast(
          r?.alreadyExist ? '已设置财报提醒' : '已设置财报提醒',
        );
      } else {
        await api.user.deleteEarningsReminder(rid);
        setRemindMap((prev) => {
          const next = { ...prev };
          delete next[code];
          return next;
        });
        setReminded((prev) => prev.filter((c) => c !== code));
        showToast('已取消提醒');
      }
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '操作失败，请稍后重试';
      showToast(msg);
    } finally {
      setRemindBusy(false);
    }
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="财报日历" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* `.dstrip` —— 在 `.fbody` 内 */}
        <View style={st.dstrip}>
          {/* ⚠️⚠️ **2026-11-29** —— 天数可能 > 7（真实财报日跨度 3~60 天）⇒ 横向可滚动 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={st.dstripRow}
          >
          {days.map((d) => {
            const active = d.index === day;
            return (
              <ScalePressable
                key={d.index}
                onPress={() => setDay(d.index)}
                scale={0.94}
                duration={120}
                style={[
                  st.dayCell,
                  {
                    backgroundColor: active ? colors.ac : colors.card,
                    /**
                     * ⚠️ 原型 `.dstrip span{ background:#fff; box-shadow:var(--sh1) }`
                     *    —— **无描边**；`.dstrip span.on{ box-shadow:0 4px 10px var(--glow) }`。
                     */
                    boxShadow: active
                      ? glowShadowCss(colors.glow, 4, 10)
                      : shadowCss(sh1Layers(colors.isDark)),
                  },
                ]}
              >
                {/* `.dstrip small{ display:block; font-size:10.5px; color:#98A1B2 }` */}
                <Text
                  style={{
                    color: active ? '#FFFFFF' : '#98A1B2',
                    fontSize: 10.5 * fontScale,
                    textAlign: 'center',
                  }}
                >
                  {d.label}
                </Text>
                {/* `.dstrip b{ font-size:15px }` */}
                <Text
                  style={{
                    color: active ? '#FFFFFF' : colors.t1,
                    fontSize: 15 * fontScale,
                    fontWeight: '700',
                    textAlign: 'center',
                    /**
                     * ⚠️ **strut 行盒补偿**：
                     * 原型 `.dstrip span` 里 `<b>` 是 **inline** 元素，
                     * 它的行盒高度由**父级 strut**（`.dstrip span` 继承 body 的
                     * 16px 字号）决定 = 24px，而不是 15px 自身的 21px。
                     * 实测原型 `.dstrip` 高 67px，RN 若按 21px 算只有 64px（少 3px），
                     * 会让下方所有内容整体上移 3px。
                     * 故显式写 `lineHeight: 24` 复刻行盒高度。
                     */
                    lineHeight: 24,
                  }}
                >
                  {d.date}
                </Text>
                {/* `.dstrip i{ position:absolute; top:3px; right:5px; font-size:9px; color:var(--ac) }` */}
                {d.count ? (
                  <Text
                    style={[
                      st.dayCount,
                      {
                        color: active ? '#FFFFFF' : colors.ac,
                        fontSize: 9 * fontScale,
                        /**
                         * ⚠️ 原型 `<i>` 是绝对定位块 → `text-align` 从父级
                         *    `.dstrip span`（`text-align:center`）**继承** →
                         *    computed = `center`。
                         */
                        textAlign: 'center',
                      },
                    ]}
                  >
                    {d.count}
                  </Text>
                ) : null}
              </ScalePressable>
            );
          })}
          </ScrollView>
        </View>

        {list.length ? (
          /* `.fcard` */
          <View style={[st.card, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) }]}>
            {list.map((e, idx) => {
              /** ⚠️ **后端接入** —— 后端以**标的代码**为键 */
              const on = !!e.code && reminded.includes(e.code);
              /**
               * ⚠️⚠️ **2026-11-29** —— `rev` 语义变了：
               *   - 老后端：`rev` = **增速百分比**（`"+8.2%"`）⇒ 涨/跌色有意义
               *   - 现在（Yahoo）：`rev` = **预估营收绝对值**（`"11.46B"`）
               *     ⇒ 是**金额**，没有涨跌方向 ⇒ 统一用中性色 `colors.t1`，
               *       不再用涨跌色（否则「营收 11.46B」被染成红色，误导）。
               *
               * ⚠️ 若后端哪天又返回带 `-` / `%` 的字符串 ⇒ 仍按涨跌色处理。
               */
              const isAmount = /^[0-9.]+[BKM]?$/.test(e.rev.trim());
              const c = !isAmount && e.rev.trim().startsWith('-') ? down : isAmount ? colors.t1 : up;
              return (
                <View
                  key={e.name}
                  style={[st.row, { borderTopColor: colors.line }, idx === 0 && { borderTopWidth: 0 }]}
                >
                  <ScalePressable
                    onPress={
                      e.code
                        ? () => navigation.navigate('Detail', { code: e.code as string })
                        : undefined
                    }
                    scale={0.99}
                    translateY={1}
                    duration={110}
                    style={st.nm}
                    accessibilityRole="button"
                    accessibilityLabel={e.name}
                  >
                    {/* `.frow .nm b{ font-size:14px; font-weight:500; display:block }` */}
                    <Text style={{ color: colors.t1, fontSize: 14 * fontScale, fontWeight: '500' }}>
                      {e.name}
                    </Text>
                    {/* `.frow .nm small{ font-size:11px; color:#98A1B2 }` */}
                    <Text style={[st.nmSub, { color: '#98A1B2', fontSize: 11 * fontScale }]}>
                      {e.slot}发布 · 预估EPS {e.eps}
                    </Text>
                  </ScalePressable>

                  {/* `.frow .fr{ text-align:right; font-size:13px }` */}
                  <View style={st.fr}>
                    {/* `.frow .fr small{ display:block; font-size:10.5px; color:#98A1B2 }` */}
                    <Text style={{ color: '#98A1B2', fontSize: 10.5 * fontScale, textAlign: 'right' }}>
                      预估营收
                    </Text>
                    <Text
                      style={{
                        color: c,
                        fontSize: 13 * fontScale,
                        fontWeight: '700',
                        textAlign: 'right',
                      }}
                    >
                      {e.rev}
                    </Text>
                  </View>

                  {/* `.mini` / `.mini.off` */}
                  <ShiftPressable
                    onPress={() => toggleRemind(e)}
                    style={[
                      st.remindBtn,
                      on
                        ? { borderColor: '#DDDDDD' }
                        : { borderColor: colors.ac },
                    ]}
                  >
                    <Text
                      style={{
                        color: on ? '#AAAAAA' : colors.ac,
                        fontSize: 11.5 * fontScale,
                      }}
                    >
                      {on ? '已提醒' : '提醒'}
                    </Text>
                  </ShiftPressable>
                </View>
              );
            })}
          </View>
        ) : (
          /* `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }` */
          <View style={st.empty}>
            <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale, textAlign: 'center' }}>
              当日暂无财报
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },

  /* `.dstrip{ display:flex; gap:6px; padding:12px 12px 0 }` */
  dstrip: { paddingTop: 12 },
  /**
   * ⚠️ **2026-11-29** —— 天数可能 > 7 ⇒ 改成**固定宽度 + 横向滚动**。
   * 7 天时观感与原型一致（`flex:1` 等分），超过 7 天可滑动。
   */
  dstripRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 12 },
  /** `.dstrip span{ flex:1; background:#fff; border-radius:12px; padding:8px 0; text-align:center; box-shadow:var(--sh1); position:relative }` */
  dayCell: {
    width: 58,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 12,
    position: 'relative',
  },
  /** `.dstrip i{ position:absolute; top:3px; right:5px; font-style:normal; font-size:9px; color:var(--ac) }` */
  dayCount: { position: 'absolute', top: 3, right: 5 },

  /** `.fcard{ margin:10px 12px 0; background:#fff; border-radius:14px; box-shadow:var(--sh1),var(--hl); overflow:hidden }` */
  card: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },

  /** `.frow{ display:flex; align-items:center; gap:10px; padding:12px 14px; border-top:1px solid rgba(120,135,165,.1); font-size:13px }` */
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  /** `.frow .nm{ flex:1; min-width:0 }` */
  nm: { flex: 1, minWidth: 0 },
  /** `.frow .nm small{ font-size:11px; color:#98A1B2 }` */
  nmSub: { marginTop: 2 },

  /** `.frow .fr{ text-align:right; font-size:13px }` */
  fr: { alignItems: 'flex-end' },

  /**
   * `.mini{ font-style:normal; flex:none; padding:3px 10px; border-radius:12px;
   *        border:1px solid var(--ac); color:var(--ac); font-size:11.5px;
   *        cursor:pointer; display:inline-block }`
   * `.mini.off{ border-color:#ddd; color:#aaa }`
   */
  remindBtn: {
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },

  /** `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }` */
  empty: { alignItems: 'center', paddingTop: 44, paddingBottom: 60 },
});
