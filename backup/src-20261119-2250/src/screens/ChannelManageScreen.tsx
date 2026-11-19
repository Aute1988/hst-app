/**
 * 频道管理 —— 对应原型 `index.html` 的 `F.频道管理` / `chRender` / `chUp` / `chGo`
 *
 * 结构：
 *   1. 提示条：点击「上移」调整顺序，点击频道名称直接跳转
 *   2. 频道列表（每行：频道名 + 「上移」按钮 / 「首位」标记）
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { Note, MiniButton, FCard } from '../components/forms';import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import { useAppStore } from '../store/useAppStore';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import { MAIN_TABS, type RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'ChannelManage'>;

/** 各 Tab 的频道（对应原型 `CH()`） */
export const CHANNEL_SETS: Record<string, string[]> = {
  market: ['A股', '港股', '美股'],
  watch: ['全部', 'A股', '港股', '美股'],
  news: ['要闻', '财报站', '美股', '港股', '新股'],
};

/**
 * ⚠️ **后端接入** —— 前后端频道名**实测已一致**（2026-11-14 复核）。
 *
 * 实测证据（`GET /user/channels?scope=news` + `PUT /user/channels`）：
 * ```
 * GET  → order = ["要闻","财报站","美股","港股","新股"]     ← 后端字面就是「财报站」
 * PUT  order = ["要闻","财报站","美股","港股","新股"] → code=0 ✅
 * PUT  order = ["要闻","财报",  "美股","港股","新股"] → code=40001
 *            「order 必须与默认频道集合一致（仅调整顺序）」
 * ```
 *
 * ⚠️ **旧实现把映射写反了**（前端名「财报站」→ 提交「财报」）
 *   ⇒ 每次「上移」保存频道顺序必然 40001 ⇒ **频道顺序永远存不下去**。
 *
 * ⇒ 现在：**前后端同名，原样透传**（保留空映射以兼容后端万一改回「财报」）。
 */
const BACK_TO_FRONT: Record<string, string> = { 财报站: '财报站', 财报: '财报站' };
const FRONT_TO_BACK: Record<string, string> = { 财报站: '财报站', 财报: '财报' };

/** 后端 → 前端 */
function toFrontNames(list: string[]): string[] {
  return list.map((c) => BACK_TO_FRONT[c] ?? c);
}

/** 前端 → 后端 */
function toBackNames(list: string[]): string[] {
  return list.map((c) => FRONT_TO_BACK[c] ?? c);
}

export function ChannelManageScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();

  const scope = route.params?.scope ?? 'market';
  const channelOrder = useAppStore((s) => s.channelOrder);
  const moveChannelUp = useAppStore((s) => s.moveChannelUp);
  const setChannelOrder = useAppStore((s) => s.setChannelOrder);
  const setTab = useAppStore((s) => s.setTab);

  /**
   * ⚠️ **后端接入** —— 频道顺序（`GET /user/channels?scope=`）。
   *
   * 后端三个 scope 都有真实数据：
   *   - `news`  → `['新股','港股','美股','财报','要闻']`
   *   - `market` → `['A股','港股','美股']`
   *   - `watch`  → `['全部','A股','港股','美股']`
   *
   * 拉到的远端顺序写回 store，之后「上移」才有 `channelOrder[scope]` 可用。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteOrder, setRemoteOrder] = useState<string[] | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.user.fetchChannels(scope).then(
      (r) => {
        if (!alive) return;
        const list = toFrontNames(r?.order ?? []);
        if (!list.length) return;
        setRemoteOrder(list);
        setChannelOrder(scope, list);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [scope, setChannelOrder]);

  /** 频道顺序：远端 > 用户保存 > 静态默认 */
  const channels = useMemo(() => {
    const base = remoteOrder ?? CHANNEL_SETS[scope] ?? CHANNEL_SETS.market;
    const saved = channelOrder[scope];
    if (saved && saved.length === base.length && saved.every((c) => base.includes(c))) {
      return saved;
    }
    return base;
  }, [channelOrder, remoteOrder, scope]);

  /**
   * ⚠️ **后端接入** —— 「上移」后同步到后端（`PUT /user/channels`）。
   *
   * ⚠️ 后端约束：`order` 必须是默认频道集合的排列，只能调顺序、不能增删。
   */
  const onMoveUp = (index: number) => {
    if (index <= 0 || index >= channels.length) return;
    const next = [...channels];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    moveChannelUp(scope, index);
    setChannelOrder(scope, next);
    setRemoteOrder(next);
    showToast('顺序已保存');
    if (!isAuditMode()) {
      api.user.updateChannels(scope, toBackNames(next)).catch(() => {
        showToast('保存失败，请稍后重试');
      });
    }
  };

  /** 点击频道名 → 跳回对应 Tab 并选中该频道 */
  const goChannel = (name: string) => {
    const tab = MAIN_TABS.find((t) => t.key === scope)?.key;
    if (tab) setTab(tab);
    navigation.navigate('Tabs');
    showToast(`已切换到「${name}」频道`);
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="频道管理" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ⚠️ `.fnote` 必须在 ScrollView 内 —— 原型 `fpage()` 的 body 全部塞进 `.scroll.fbody` */}
        <Note>点击「上移」调整顺序，点击频道名称直接跳转</Note>

        <FCard>
          {channels.map((name, i) => (
            <View
              key={name}
              style={[st.row, { borderTopColor: colors.rowLine, borderTopWidth: i === 0 ? 0 : 1 }]}
            >
              <ScalePressable
                onPress={() => goChannel(name)}
                scale={0.99}
                translateY={1}
                duration={110}
                style={{ flex: 1 }}
              >
                {/* ⚠️ 原型 `.frow .nm b{ font-size:14px; font-weight:500; display:block }` */}
                <Text style={{ color: colors.t1, fontSize: 14 * fontScale, fontWeight: '500' }}>
                  {name}
                </Text>
              </ScalePressable>

              {i > 0 ? (
                <MiniButton label="上移" onPress={() => onMoveUp(i)} />
              ) : (
                <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale }}>首位</Text>
              )}
            </View>
          ))}
        </FCard>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    /**
     * ⚠️ 原型 `.frow{ padding:12px 14px }` —— 垂直内边距是 **12px**（不是 13）。
     *   实测金标：首行（无 border-top）高 **44px** = 12+20+12；
     *   次行（有 1px border-top）高 **49px** = 12+24+12+1。
     */
    paddingVertical: 12,
  },
});
