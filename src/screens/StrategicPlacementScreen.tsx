/**
 * 战略配售 —— 1:1 对应原型 `index.html` 的 `F.战略配售` / `plRender` / `plDo`
 *
 * 原型（L1751-1754）：
 * ```js
 * const PLACE=[
 *   {n:'星海智能 基石配售',m:'HK',p:'32.80',lock:'12.50%',min:'5,000万股',pr:.72,end:'10-28'},
 *   {n:'Nova Robotics 战略投资',m:'US',p:'21.00',lock:'8.36%',min:'1,200万股',pr:.45,end:'10-27'},
 *   {n:'安和医疗 锚定配售',m:'HK',p:'18.60',lock:'3.18%',min:'8,800万股',pr:.91,end:'10-29'},
 *   {n:'华东新材 定增配售',m:'CN',p:'15.32',lock:'21.40%',min:'2.6亿股',pr:.33,end:'11-02'}];
 * F.战略配售=()=>{fpage('战略配售',`<div class="fnote">战略配售仅面向专业投资者（PI），
 *   认购前需完成资质认证，锁定期内不可卖出</div><div id="plBody"></div>`);plRender()};
 * function plRender(){fill('plBody',PLACE.map((x,i)=>{const on=fsArr('pl').includes(i);
 *   return `<div class="fcard fp">
 *     <div class="ih"><b>${x.n}</b><span class="mk ${x.m}">${x.m==='CN'?'A':x.m}</span><em>截止 ${x.end}</em></div>
 *     <div class="kv4 num">
 *       <div><small>发行价格</small>${x.p}</div>
 *       <div><small>中签率</small>${x.lock}</div>
 *       <div><small>发行总数</small>${x.min}</div>
 *       <div><small>已认购</small>${Math.round(x.pr*100)}%</div></div>
 *     <div class="prog"><i style="width:${x.pr*100}%"></i></div>
 *     <button class="fbtn ${on?'ghost':''}" onclick="plDo(${i})">${on?'已认购 · 点击取消':'认购'}</button>
 *   </div>`}).join(''))}
 * ```
 *
 * ⚠️ **市场徽标文案**：`x.m==='CN'?'A':x.m` —— A股显示 `A`，港股 `HK`，美股 `US`。
 * ⚠️ **`.kv4` 有 `.num` 类** → letter-spacing `.2px` 继承到所有子文本（含 `<small>`）。
 * ⚠️ **`.prog` 高度是 4px**（`index.html` L780 `.prog{height:4px}` 覆盖 L673 的 6px）。
 * ⚠️ **`.prog i` 背景是 `var(--acg)` 渐变**（不是纯色）→ 必须用 `<AccentGradient>`。
 * ⚠️ **`.fnote` 已按用户需求 8 整段移除**（页面直接从卡片列表开始）。
 * ⚠️ **`.fnote` 在 `.fbody`（可滚动区）内** → RN 侧必须放进 `ScrollView`。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { FCard } from '../components/forms';
import { ConfirmDialog } from '../components/confirmDialog';
import { AccentGradient, GradientButton } from '../components/hero';
import { useToast } from '../components/toast';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiPlacement } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 原型 `PLACE` —— 照搬写死值，不做任何推算（规范 0.4.1） */
interface ProtoPlace {
  /** 名称 */
  n: string;
  /** 市场 */
  m: 'CN' | 'HK' | 'US';
  /** 发行价格 */
  p: string;
  /** 中签率 */
  lock: string;
  /** 发行总数 */
  min: string;
  /** 认购进度 0~1 */
  pr: number;
  /** 截止日 */
  end: string;
  /**
   * ⚠️ **后端接入** —— 配售代码（后端 `GET /config/placements` 返回）。
   *
   * 静态列表不填（此时认购 / 取消只改本地状态）。
   */
  c?: string;
  /**
   * ⚠️ **后端接入** —— 是否已认购（后端 `subscribed` 字段）。
   */
  on?: boolean;
}

const PLACE: ProtoPlace[] = [
  { n: '星海智能 基石配售', m: 'HK', p: '32.80', lock: '12.50%', min: '5,000万股', pr: 0.72, end: '10-28' },
  { n: 'Nova Robotics 战略投资', m: 'US', p: '21.00', lock: '8.36%', min: '1,200万股', pr: 0.45, end: '10-27' },
  { n: '安和医疗 锚定配售', m: 'HK', p: '18.60', lock: '3.18%', min: '8,800万股', pr: 0.91, end: '10-29' },
  { n: '华东新材 定增配售', m: 'CN', p: '15.32', lock: '21.40%', min: '2.6亿股', pr: 0.33, end: '11-02' },
];

/** 原型 `.mk` 的市场徽标配色（`index.html` L116-117） */
const MK_COLOR: Record<ProtoPlace['m'], string> = {
  HK: '#E5484D',
  US: '#3E7BF2',
  CN: '#F0912C',
};

export function StrategicPlacementScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();

  /** 已认购集合（原型 `fsArr('pl')` —— 存索引） */
  const [subscribed, setSubscribed] = useState<number[]>([]);

  /**
   * ⚠️ **后端接入** —— 战略配售列表（`GET /config/placements`）。
   *
   * 后端实测当前**返回空数组** ⇒ 保留静态 `PLACE`，后端有数据自动生效。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remotePlaces, setRemotePlaces] = useState<ApiPlacement[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchPlacements().then(
      (r) => {
        if (alive) setRemotePlaces(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **后端接入** —— 配售列表（后端优先，回退静态）。
   */
  const places = useMemo<ProtoPlace[]>(() => {
    if (!remotePlaces.length) return PLACE;
    return remotePlaces.map((p) => ({
      n: p.name,
      m: p.market === 'HK' ? 'HK' : p.market === 'US' ? 'US' : 'CN',
      p: String(p.price),
      lock: `${p.winRate}%`,
      min: p.total,
      pr: p.progress > 1 ? p.progress / 100 : p.progress,
      end: p.deadline,
      /** 后端代码（认购 / 取消认购时用） */
      c: p.code,
      /** 后端「已认购」标记 */
      on: p.subscribed,
    }));
  }, [remotePlaces]);

  /**
   * 二次确认弹窗状态（用户需求 10）：
   *   - 认购     → 「是否确定确认订购？」  确定 / 取消
   *   - 取消认购 → 「是否确定取消认购？」  确定 / 取消
   */
  const [confirm, setConfirm] = useState<{ index: number; cancel: boolean } | null>(null);

  const on = useMemo(() => new Set(subscribed), [subscribed]);

  /** 点击「认购 / 已认购 · 点击取消」 → 先弹确认框 */
  const requestToggle = (index: number, isCancel: boolean) => {
    setConfirm({ index, cancel: isCancel });
  };

  /**
   * 确认后执行
   *
   * ⚠️ **后端接入** —— 认购 / 取消认购同步到后端
   *   （`POST /config/placements/{code}/subscribe` / `.../unsubscribe`）。
   */
  const applyToggle = async () => {
    if (!confirm) return;
    const { index, cancel } = confirm;
    setConfirm(null);

    const target = places[index];
    /** 后端有代码 ⇒ 走真实接口 */
    if (target?.c && !isAuditMode()) {
      try {
        if (cancel) {
          await api.content.unsubscribePlacement(target.c);
        } else {
          await api.content.subscribePlacement(target.c);
        }
      } catch (e) {
        const msg = e instanceof api.ApiError ? e.message : '操作失败，请稍后重试';
        showToast(msg);
        return;
      }
    }

    setSubscribed((s) =>
      cancel ? s.filter((v) => v !== index) : s.includes(index) ? s : [...s, index],
    );
    showToast(cancel ? '已取消认购' : '认购成功');
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="战略配售" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/**
         * ⚠️ 用户需求 8：**去掉上方提示词**
         *   原型 `F.战略配售` 里的
         *   `<div class="fnote">战略配售仅面向专业投资者（PI），认购前需完成资质认证，锁定期内不可卖出</div>`
         *   已整段移除（页面直接从卡片列表开始）。
         */}

        {places.map((x, i) => {
          const active = on.has(i) || x.on === true;
          const pct = Math.round(x.pr * 100);
          return (
            <FCard padded key={x.n}>
              {/* `.ih` —— 名称 + 市场徽标 + 截止日 */}
              <View style={st.ih}>
                <Text style={[st.ihName, { color: colors.t1, fontSize: 15 * fontScale }]}>
                  {x.n}
                </Text>
                <Text style={[st.mk, { backgroundColor: MK_COLOR[x.m], fontSize: 10 * fontScale }]}>
                  {x.m === 'CN' ? 'A' : x.m}
                </Text>
                <Text
                  style={[
                    st.ihEm,
                    { color: colors.ac, backgroundColor: colors.tint, fontSize: 11 * fontScale },
                  ]}
                >
                  截止 {x.end}
                </Text>
              </View>

              {/* `.kv4.num` —— font-size:13px / font-weight:600 / letter-spacing:.2px */}
              <View style={st.kv4}>
                {(
                  [
                    { label: '发行价格', value: x.p },
                    { label: '中签率', value: x.lock },
                    { label: '发行总数', value: x.min },
                    { label: '已认购', value: `${pct}%` },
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

              {/* `.prog` —— 高 4px / 圆角 3px / 轨道 #EEF0F4 */}
              <View style={[st.progTrack, { backgroundColor: colors.isDark ? '#18223A' : '#EEF0F4' }]}>
                <View style={[st.progFill, { width: `${x.pr * 100}%` }]}>
                  {/* `.prog i{ background:var(--acg) }` —— 强调色水平渐变 */}
                  <AccentGradient style={StyleSheet.absoluteFill} />
                </View>
              </View>

              {/* `.fbtn` / `.fbtn.ghost` */}
              <GradientButton
                label={active ? '已认购 · 点击取消' : '认购'}
                ghost={active}
                onPress={() => requestToggle(i, active)}
              />
            </FCard>
          );
        })}
      </ScrollView>

      {/* 用户需求 10：认购 / 取消认购 二次确认弹窗 */}
      <ConfirmDialog
        visible={!!confirm}
        title={confirm?.cancel ? '是否确定取消认购？' : '是否确定确认订购？'}
        confirmText="确定"
        cancelText="取消"
        onConfirm={() => {
          void applyToggle();
        }}
        onCancel={() => setConfirm(null)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },

  /* ---------------- `.ih` ---------------- */
  /** `.ih{display:flex;align-items:center;gap:6px}` */
  ih: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** `.ih b{font-size:15px}` —— `<b>` 默认 700 */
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
  /** `.ih em{margin-left:auto;font-style:normal;font-size:11px;color:var(--ac);background:var(--tint);padding:2px 8px;border-radius:10px;white-space:nowrap}` */
  ihEm: {
    marginLeft: 'auto',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },

  /* ---------------- `.kv4` ---------------- */
  /**
   * `.kv4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:13px;
   *       font-weight:600;margin:10px 0 4px}`
   *
   * ⚠️ **外边距合并**：
   *   - 上 10px 与前一个兄弟 `.ih`（margin-bottom 0）合并 → 10px
   *   - 下 4px 与后一个兄弟 `.prog`（margin-top 8px）合并 → **8px**（取大）
   * 故 `marginBottom` 归 0，把 8px 交给 `.prog` 的 `marginTop`。
   */
  kv4: { flexDirection: 'row', gap: 6, marginTop: 10, marginBottom: 0 },
  kv4Item: { flex: 1 },
  /** `.kv4 small{display:block;font-size:10.5px;color:#98A1B2;font-weight:400;margin-bottom:2px}` */
  kv4Label: { marginBottom: 2, fontWeight: '400', letterSpacing: 0.2 },
  kv4Value: {},

  /* ---------------- `.prog` ---------------- */
  /** `.prog{height:4px;border-radius:3px;background:#EEF0F4;overflow:hidden;margin-top:8px}` */
  progTrack: {
    height: 4,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 8,
  },
  /** `.prog i{display:block;height:100%;border-radius:3px;background:var(--acg)}` */
  progFill: { height: '100%', borderRadius: 3, overflow: 'hidden' },
});
