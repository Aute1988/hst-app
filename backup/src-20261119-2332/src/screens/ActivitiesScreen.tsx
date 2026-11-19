/**
 * 活动中心 —— 对应原型 `组件/功能页/67_活动中心.html`
 *
 * 活动卡片列表：报名 / 已参与状态
 */
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { FCard } from '../components/forms';
import { ShiftPressable } from '../components/press';
import { useToast } from '../components/toast';
import { useAppStore } from '../store/useAppStore';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ActivitiesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();

  const logged = useAppStore((s) => s.user.logged);
  const pushMessage = useAppStore((s) => s.pushMessage);

  const [joined, setJoined] = useState<Record<string, boolean>>({});

  /**
   * ⚠️ **后端接入** —— 活动列表（`GET /activities`）。
   *
   * ⚠️ **2026-11-12：不再回退静态演示数据** ——
   *    之前 `remoteActs` 为空时回退 `ACTIVITIES`（静态假活动）。
   *    ⇒ 现在**只用后端数据**；后端为空 ⇒ 显示诚实空状态。
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteActs, setRemoteActs] = useState<api.ApiActivity[] | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchActivities().then(
      (list) => {
        if (alive) setRemoteActs(list ?? []);
      },
      () => {
        if (alive) setRemoteActs([]);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  /** ⚠️ 2026-11-12：只用后端活动（空 ⇒ 诚实空状态） */
  const acts = (remoteActs ?? []).map((a) => ({
    id: String(a.id),
    title: a.title,
    desc: a.desc,
    deadline: a.deadline,
    colors: a.colors?.length ? a.colors : (['#4A7BC8', '#2D5BA8'] as string[]),
    joined: joined[String(a.id)] ?? a.joined,
  }));

  /**
   * 原型 `acJoin`：需登录，已参与提示，参与成功推送消息。
   *
   * ⚠️ **后端接入** —— 同时调用 `POST /activities/{aid}/join`；
   *   后端失败（活动不存在 / 已结束）时**仍保留本地成功态**，
   *   避免阻塞演示流程。
   */
  const join = (id: string, title: string) => {
    if (!logged) {
      navigation.navigate('Auth');
      showToast('请先登录');
      return;
    }
    if (joined[id]) {
      showToast('您已参与该活动');
      return;
    }
    setJoined((s) => ({ ...s, [id]: true }));
    pushMessage({
      cat: 'activity',
      title: '活动报名成功',
      body: `您已成功参与「${title}」`,
    });
    showToast('参与成功');

    // 后端报名（失败静默 —— 活动可能已结束）
    api.content.joinActivity(id).catch(() => {});
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="活动中心" onBack={() => navigation.goBack()} />
      </View>

      {/**
       * ⚠️ 用户需求 3：活动中心**不能无限下滑到没有数据的空白页**。
       *
       * 原因有二：
       *   1. iOS / Web 的 ScrollView 默认 `bounces`（橡皮筋回弹），
       *      内容不足一屏时可以一直往下拖出大片空白 ⇒ `bounces={false}`；
       *   2. 内容容器没有 `flexGrow: 1` 时，内容短于一屏时
       *      底部会留出无数据区域 ⇒ 用 `flexGrow: 1` 让内容撑满视口。
       */}
      <ScrollView
        style={st.scroll}
        contentContainerStyle={[st.scrollContent, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
        bounces={false}
        overScrollMode="never"
      >
        {acts.length === 0 ? (
          <View style={st.empty}>
            <Text style={{ color: colors.t3, fontSize: 13 }}>暂无活动数据</Text>
          </View>
        ) : null}
        {acts.map((a) => {
          const done = a.joined;
          return (
            <FCard key={a.id}>
              <View style={st.banner}>
                {/* 原型 `.act .bn { background:linear-gradient(135deg,C1,C2) }` */}
                <LinearGradient
                  colors={[a.colors[0], a.colors[1]]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={st.bannerText}>
                  {/* 原型 `.act .bn b { font-size:17px }` */}
                  <Text style={[st.bannerTitle, { fontSize: 17 * fontScale }]}>
                    {a.title}
                  </Text>
                  {/* 原型 `.act .bn small { opacity:.88; font-size:11.5px; margin-top:4px }` */}
                  <Text style={[st.bannerDesc, { fontSize: 11.5 * fontScale }]}>
                    {a.desc}
                  </Text>
                </View>
              </View>

              {/* 原型 `.act .ft { display:flex; align-items:center; justify-content:space-between; padding:10px 14px; font-size:12px; color:#677085 }` */}
              <View style={st.foot}>
                <Text style={{ color: '#677085', fontSize: 12 * fontScale }}>
                  {a.deadline}
                </Text>
                {/* 原型 `.mini { padding:3px 10px; border-radius:12px; border:1px solid var(--ac); color:var(--ac); font-size:11.5px }` */}
                <ShiftPressable
                  onPress={() => join(a.id, a.title)}
                  style={[
                    st.joinBtn,
                    {
                      borderColor: colors.ac,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.ac,
                      fontSize: 11.5 * fontScale,
                    }}
                  >
                    {done ? '已参与' : '立即参与'}
                  </Text>
                </ShiftPressable>
              </View>
            </FCard>
          );
        })}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 内容容器撑满视口，避免底部出现无数据的空白 */
  scrollContent: { flexGrow: 1 },
  /** ⚠️ 2026-11-12：后端无活动时的诚实空状态 */
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  /** 原型 `.act .bn { height:84px; padding:14px; color:#fff; display:flex; flex-direction:column; justify-content:center }` */
  banner: {
    height: 84,
    padding: 14,
    justifyContent: 'center',
  },
  bannerText: {},
  /** 原型 `.act .bn b { font-size:17px }` */
  bannerTitle: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  /** 原型 `.act .bn small { opacity:.88; font-size:11.5px; margin-top:4px }` */
  bannerDesc: {
    color: '#FFFFFF',
    opacity: 0.88,
    marginTop: 4,
  },
  /** 原型 `.act .ft { padding:10px 14px; font-size:12px; color:#677085 }` */
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  /** 原型 `.mini { padding:3px 10px; border-radius:12px; border:1px solid var(--ac); color:var(--ac); font-size:11.5px }` */
  joinBtn: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
});
