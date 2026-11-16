/**
 * 关于页 —— 对应原型 `组件/功能页/71_关于.html` / `index.html` 的 `F.关于`
 *
 * 内容：版本号、检查更新、用户协议 / 隐私政策 / 风险披露声明、评分、版权。
 *
 * ⚠️ 协议条目在原型里是 `openDoc(t)` → **push 一张新的二级页**（`DocScreen`），
 *    不是在关于页内联展开。
 */
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FCard } from '../components/forms';
import { NavBar } from '../components/ui';
import { useToast } from '../components/toast';
import { ShiftPressable } from '../components/press';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import { APK_DOWNLOAD_URL } from '../api/config';
import type { ApiAppInfo } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function AboutScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();

  /**
   * ⚠️ **后端接入** —— 版本信息（`GET /app/info`）。
   *
   * 后端返回：`version` / `latestVersion` / `forceUpdate` / `updateUrl` /
   *           `updateNote` / `contact{ hotline, email, wechat }`。
   *
   * 拿不到时回退原型静态 `v7.8.0`。
   */
  const [appInfo, setAppInfo] = useState<ApiAppInfo | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content
      .fetchAppInfo()
      .then((d) => {
        if (alive) setAppInfo(d ?? null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const version = appInfo?.version ?? '7.8.0';
  const latest = appInfo?.latestVersion ?? version;

  /**
   * ⚠️ **下载链接兜底**（2026-11-16）。
   *
   * 后端 `/app/info` 的 `updateUrl` 写的是**假域名**
   *   `https://cdn.hst.com/app/hst-7.8.0.apk`
   *   （DNS 能解析，但连接超时 ⇒ 下载必然失败）。
   *
   * ⇒ 判断域名是否是 `cdn.hst.com` ⇒ 换成服务器上的**真实** APK 地址
   *    `http://159.75.129.77:88/app/hstapp.apk`（后端已实测 200 / 29,476,973 字节）。
   *
   * 后端哪天改成真实地址，本兜底自动失效（走后端给的 `updateUrl`）。
   */
  const resolveDownloadUrl = (): string => {
    const u = appInfo?.updateUrl ?? '';
    if (!u) return APK_DOWNLOAD_URL;
    if (/^https?:\/\/cdn\.hst\.com/i.test(u)) return APK_DOWNLOAD_URL;
    return u;
  };

  /** 打开下载链接（浏览器 / 系统下载器） */
  const openDownload = (): void => {
    const url = resolveDownloadUrl();
    Linking.openURL(url).catch(() => {
      showToast('无法打开下载链接，请稍后重试');
    });
  };

  const rows: { label: string; onPress: () => void }[] = [
    {
      label: '检查更新',
      onPress: () => {
        if (!appInfo) {
          showToast('当前已是最新版本');
          return;
        }
        if (appInfo.forceUpdate) {
          showToast(`发现新版本 v${latest}，请立即更新`);
          openDownload();
          return;
        }
        if (latest !== version) {
          showToast(`发现新版本 v${latest}，请前往应用商店更新`);
          openDownload();
          return;
        }
        showToast('当前已是最新版本');
      },
    },
    {
      label: '用户协议',
      onPress: () => navigation.navigate('Doc', { title: '用户协议', type: 'userAgreement' }),
    },
    {
      label: '隐私政策',
      onPress: () => navigation.navigate('Doc', { title: '隐私政策', type: 'privacyPolicy' }),
    },
    {
      label: '风险披露声明',
      onPress: () =>
        navigation.navigate('Doc', { title: '风险披露声明', type: 'riskDisclosure' }),
    },
    { label: '给我们评分', onPress: () => showToast('感谢您的支持') },
  ];

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="关于" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/**
         * 原型 `index.html` L1944 / `组件/功能页/71_关于.html`：
         *   `<div style="text-align:center;padding:30px 0 10px">
         *      <div class="sp-logo" style="justify-content:center;margin:0">${LOGO_HTML}</div>
         *      <p style="color:#98A1B2;font-size:12px;margin-top:10px">版本 v7.8.0（演示版）</p>
         *    </div>`
         *
         * ⚠️ `LOGO_HTML` 取自启动页 `.sp-logo` 的 innerHTML，
         *    而**启动页在渲染时已被移除**（`closeSplash()` → `s.remove()`）
         *    → `LOGO_HTML` 恒为**空串** → 关于页的 `.sp-logo` 是**空 div**（高度 0）。
         *
         *    故 RN 端**不得**渲染任何 logo 图形 / 「华盛通」文字。
         */}
        <View style={st.headerWrap}>
          {/* 原型 `<div class="sp-logo" style="justify-content:center;margin:0">` —— 内容为空 */}
          <View style={st.spLogo} />
          <Text style={[st.version, { color: '#98A1B2', fontSize: 12 * fontScale }]}>
            版本 v{version}
          </Text>
        </View>

        {/**
         * 原型 `<div class="fcard">` + 5 个 `.frow`：
         *   `<div class="frow" onclick="..."><div class="nm"><b>检查更新</b></div><div class="fr">›</div></div>`
         * `.frow{ padding:12px 14px; border-top:1px solid rgba(120,135,165,.1) }`
         * `.frow .nm b{ font-size:14px; font-weight:500; display:block }`
         * `.frow .fr{ text-align:right; font-size:13px }`
         */}
        <FCard>
          {rows.map((r, i) => (
            <ShiftPressable
              key={r.label}
              onPress={r.onPress}
              style={[
                st.frow,
                { borderTopColor: colors.rowLine },
                i === 0 && { borderTopWidth: 0 },
              ]}
            >
              <View style={st.nm}>
                <Text style={[st.rowLabel, { color: colors.t1, fontSize: 14 * fontScale }]}>
                  {r.label}
                </Text>
              </View>
              {/* 原型 `<div class="fr">›</div>` —— 13px、`text-align:right`、色继承 `--t1` */}
              <Text style={[st.fr, { color: colors.t1, fontSize: 13 * fontScale }]}>›</Text>
            </ShiftPressable>
          ))}
        </FCard>

        {/**
         * 原型：`©2026 vbkr.com All rights reserved`
         *   `<p style="text-align:center;color:#C0C6D0;font-size:11px;margin-top:24px">`
         */}
        <Text style={[st.copyright, { color: '#C0C6D0', fontSize: 11 * fontScale }]}>
          ©2026 vbkr.com All rights reserved
        </Text>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `<div style="text-align:center;padding:30px 0 10px">` */
  headerWrap: { alignItems: 'center', paddingTop: 30, paddingBottom: 10 },
  /**
   * 原型 `<div class="sp-logo" style="justify-content:center;margin:0">`。
   * ⚠️ `LOGO_HTML` 恒为空串（启动页已被移除）→ 该 div **无内容、无高度**。
   */
  spLogo: { height: 0 },
  /** 原型 `<p style="color:#98A1B2;font-size:12px;margin-top:10px">` */
  version: { marginTop: 10, textAlign: 'center' },
  /** 原型 `.frow{ display:flex; align-items:center; gap:10px; padding:12px 14px }` */
  frow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderTopWidth: 1,
  },
  /** 原型 `.frow .nm{ flex:1; min-width:0 }` */
  nm: { flex: 1, minWidth: 0 },
  /** 原型 `.frow .nm b{ font-size:14px; font-weight:500; display:block }` */
  rowLabel: { fontWeight: '500' },
  /** 原型 `.frow .fr{ text-align:right; font-size:13px }` */
  fr: { textAlign: 'right' },
  copyright: { textAlign: 'center', marginTop: 24 },
});
