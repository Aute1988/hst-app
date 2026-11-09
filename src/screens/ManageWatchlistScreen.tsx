/**
 * 管理自选 —— 对应原型 `index.html` 的 `openManage()` / `mgHtml()` / `mvTop()`
 *
 * 原型（L1762-1767）：
 *   function openManage(){
 *     if(!S.watch.length){toast('暂无自选，请先添加');return}
 *     push(`<div class="nav"><span class="bk" onclick="pop();renderWatch()">${IC.back}</span>管理自选</div>
 *           <div class="scroll" id="mgList">${mgHtml()}</div>`);
 *   }
 *   function mgHtml(){
 *     return S.watch.map((k,i)=>`<div class="srow" style="cursor:default">
 *       <div class="nm"><b>${Q[k].name}</b><small>${Q[k].code}</small></div>
 *       <button style="color:var(--orange);margin-right:18px" onclick="mvTop(${i})">置顶</button>
 *       <button style="color:var(--up)" onclick="…删除…">删除</button></div>`).join('')
 *   }
 *   function mvTop(i){const [k]=S.watch.splice(i,1);S.watch.unshift(k);save();…;toast('已置顶')}
 *
 * ⚠️ 这是**二级页**（原型用 `push()`），故 RN 侧也注册为独立路由。
 */
import React, { useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import { useAppStore } from '../store/useAppStore';
import { findQuote } from '../data/quotes';
import { GLOBAL_COLORS } from '../theme/tokens';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ManageWatchlistScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();

  const watchlist = useAppStore((s) => s.watchlist);
  const setWatchlist = useAppStore((s) => s.setWatchlist);

  /**
   * ⚠️ **后端接入** —— 自选列表（`GET /user/watchlist`）。
   *
   * 后端实测当前返回空数组（测试账号未加自选）⇒ 保留本地列表。
   * 后端有数据 ⇒ 用后端覆盖本地。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.user.fetchWatchlist().then(
      (r) => {
        if (!alive) return;
        const list = r ?? [];
        if (!list.length) return;
        setWatchlist(list.map((w) => w.code));
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [setWatchlist]);

  /**
   * 置顶（原型 `mvTop`）
   *
   * ⚠️ **后端接入** —— 同步自选排序（`PUT /user/watchlist`）。
   */
  const moveTop = (code: string) => {
    const next = [code, ...watchlist.filter((c) => c !== code)];
    setWatchlist(next);
    showToast('已置顶');
    if (!isAuditMode()) {
      api.user.reorderWatch(next).catch(() => {
        showToast('保存失败，请稍后重试');
      });
    }
  };

  /**
   * 删除
   *
   * ⚠️ **后端接入** —— 删除自选（`DELETE /user/watchlist/{code}`）。
   */
  const remove = (code: string) => {
    setWatchlist(watchlist.filter((c) => c !== code));
    showToast('已删除');
    if (!isAuditMode()) {
      api.user.removeWatch(code).catch(() => {
        showToast('删除失败，请稍后重试');
      });
    }
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="管理自选" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {watchlist.length === 0 ? (
          <View style={st.empty}>
            <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale }}>已全部删除</Text>
          </View>
        ) : (
          watchlist.map((code, i) => {
            const q = findQuote(code);
            if (!q) return null;
            /** 市场标签底色（CN 橙 / HK 红 / US 蓝）—— 与 `market.tsx` 一致 */
            const mkBg = q.mkt === 'CN' ? '#F0912C' : q.mkt === 'HK' ? '#E5484D' : '#3E7BF2';
            /** 交易所标签文本：SH / SZ / HK / US */
            const mkText = q.exch ?? q.mkt;
            return (
              <View
                key={code}
                style={[
                  st.row,
                  {
                    backgroundColor: colors.card,
                    borderTopColor: i === 0 ? 'transparent' : 'rgba(120,135,165,0.12)',
                    borderTopWidth: i === 0 ? 0 : 1,
                  },
                ]}
              >
                <View style={st.nm}>
                  <Text style={{ color: colors.t1, fontSize: 14.5 * fontScale, fontWeight: '500' }}>
                    {q.name}
                  </Text>
                  <View style={st.nmMeta}>
                    {/**
                     * ⚠️ 用户需求：管理自选页需标明 **HK / US / SZ / SH**（市场标签）。
                     * 与 `market.tsx` 的 `StockRow` 保持一致：交易所优先，取不到时回退到市场。
                     */}
                    <Text style={[st.mkTag, { backgroundColor: mkBg, fontSize: 10 * fontScale }]}>
                      {mkText}
                    </Text>
                    <Text style={{ color: colors.t3, fontSize: 11 * fontScale }}>{q.code}</Text>
                  </View>
                </View>

                {/* 原型 `mgHtml()`：置顶（橙色）+ 删除（涨跌红） */}
                <ScalePressable
                  onPress={() => moveTop(code)}
                  scale={0.9}
                  duration={120}
                  hitSlop={8}
                  style={st.btn}
                >
                  <Text style={{ color: GLOBAL_COLORS.orange, fontSize: 14 * fontScale }}>置顶</Text>
                </ScalePressable>
                <ScalePressable
                  onPress={() => remove(code)}
                  scale={0.9}
                  duration={120}
                  hitSlop={8}
                  style={[st.btn, { marginRight: 14 }]}
                >
                  <Text style={{ color: GLOBAL_COLORS.up, fontSize: 14 * fontScale }}>删除</Text>
                </ScalePressable>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `.srow{ padding:10px 14px }` */
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  nm: { flex: 1 },
  /** 名称下的「标签 + 代码」一行 */
  nmMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 3, gap: 4 },
  /** 市场标签（SH / SZ / HK / US）—— 与 `market.tsx` 的 `.mkTag` 一致 */
  mkTag: {
    color: '#FFFFFF',
    fontWeight: '600',
    lineHeight: 14,
    paddingHorizontal: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  btn: { marginRight: 18 },
  empty: { alignItems: 'center', paddingTop: 60 },
});
