/**
 * 会话引导 —— 启动时恢复 token、拉取用户资料
 *
 * ## 职责
 *
 * 1. 从 `AsyncStorage` 恢复 `accessToken`（后端 session 有效则继续用）；
 * 2. 若已登录 → 拉取 `GET /user/profile` 同步昵称 / 头像等；
 * 3. 拉取 `GET /account/status` 同步开户状态与**交易权限**；
 * 4. 绑定「401 未登录」回调 —— token 失效时清本地登录态并弹登录层。
 *
 * ⚠️ **不阻塞启动** —— 网络失败时静默降级（保留本地状态）。
 */
import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as api from '../api';
import { useAppStore } from '../store/useAppStore';
import { isAuditMode } from '../utils/audit';

/** token 存储 key（与 `api/config.ts` 一致） */
const TOKEN_KEY = 'hst.token';
const REFRESH_KEY = 'hst.refreshToken';

/**
 * 启动时恢复会话。
 *
 * @param onUnauthorized token 失效时的回调（通常弹登录层）
 */
export function useSessionBootstrap(onUnauthorized?: () => void): void {
  const setUser = useAppStore((s) => s.setUser);
  const setAccount = useAppStore((s) => s.setAccount);
  const setTradePerm = useAppStore((s) => s.setTradePerm);

  useEffect(() => {
    let alive = true;

    /**
     * ⚠️ **审计模式** —— `?audit=1` 时不恢复会话。
     *
     * 审计脚本会自行注入「已登录 / 已开户」状态到 localStorage，
     * 若这里再拉后端资料覆盖，1:1 基线就被污染了。
     */
    if (isAuditMode()) return;

    // 绑定 401 回调
    api.setUnauthorizedHandler(() => {
      if (!alive) return;
      useAppStore.getState().logout();
      AsyncStorage.multiRemove([TOKEN_KEY, REFRESH_KEY]).catch(() => {});
      api.setRefreshToken(null);
      onUnauthorized?.();
    });

    (async () => {
      try {
        /**
         * ⚠️ **后端接入** —— **不再探活**（2026-11-13）。
         *
         * 背景：旧逻辑先探活（`GET /app/info`，**3s 超时**），
         *   探活超时就把主地址标记为「不可达」⇒ 后续业务请求全部回退到
         *   备用地址 `195.75.129.77`（**地址本身是打错的废弃旧机，永远不通**）
         *   ⇒ **APK 上注册/登录一直「网络异常」**。
         *
         * ⇒ 现在是**单地址直连**（`API_BASE`），无需任何前置探测。
         */

        // 1) 恢复 token
        const token = await AsyncStorage.getItem(TOKEN_KEY);
        if (!token) return;
        api.setAccessToken(token);

        /**
         * ⚠️ **后端接入** —— 恢复 refreshToken。
         *
         * 用于 `40100` 时自动续期（`client.ts` 的 `renewAccessToken`）。
         * 后端 `expiresIn: 7200` ⇒ 没有它用户放一会儿回来就得重新登录。
         */
        const rt = await AsyncStorage.getItem(REFRESH_KEY);
        if (rt) api.setRefreshToken(rt);

        // 2) 拉取用户资料
        try {
          const p = await api.auth.fetchProfile();
          if (!alive || !p) return;
          setUser({
            logged: !!p.logged,
            email: p.email ?? '',
            phone: p.phone ?? '',
            org: p.org ?? '',
            nickname: p.nickname,
            avatar: p.avatar,
            /**
             * ⚠️ **自定义图片头像**（2026-11-14）——
             *    后端 `GET /user/profile` 当前**不下发** `avatarUrl`
             *    （只返回索引 `avatar`），故这里不覆盖本地已保存的图片头像。
             *    后端支持后（见缺陷清单 B-31）会自动下发并生效。
             */
            ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
            /**
             * ⚠️ **后端接入（1111）** —— 登录密码 / 资金密码设置状态。
             *
             * 后端 `GET /user/profile` 直接下发 `hasPassword` / `hasFundPassword`；
             * 不写入的话，设置页永远显示「未设置」，且改密弹层会走错分支
             * （已设置 ⇒ `PUT /account/password`，未设置 ⇒ `POST /auth/reset-password`）。
             */
            hasPassword: !!p.hasPassword,
            hasFundPassword: !!p.hasFundPassword,
          });
        } catch {
          // token 已失效 ⇒ 401 回调已触发，清理即可
          return;
        }

        // 3) 拉取账户状态 + 交易权限
        try {
          const st = await api.account.fetchAccountStatus();
          if (!alive || !st) return;
          /**
           * ⚠️ **2026-11-14 实测修正** —— **不能用后端 `openStep` 覆盖本地进度**。
           *
           * 实测证据：
           * ```
           * 提交实名认证后 GET /account/status:
           *   identitySubmitted: true
           *   auditStatus: "pending"
           *   openStep: 0          ← ⚠️ 后端没有推进！
           * ```
           * ⇒ 若直接用 `st.openStep` 覆盖，App 重启后用户被**打回第 0 步**，
           *   再次提交实名 ⇒ 后端返 `40302 实名认证资料审核中，请勿重复提交`
           *   ⇒ **用户卡死在开户第一步**。
           *
           * ⇒ 改为**自行推导**步骤（与本地写入口径一致）：
           *   已开户 → 3；有银行卡 → 2；已提交实名 → 1；否则 0。
           */
          const derivedStep = st.opened
            ? 3
            : (st.cards?.length ?? 0) > 0
              ? 2
              : st.identitySubmitted
                ? 1
                : (st.openStep ?? 0);
          setAccount({
            opened: !!st.opened,
            openStep: derivedStep,
            accountType: (st.accountType as 'cn' | 'hk' | 'us' | undefined) ?? undefined,
            accountNo: st.accountNo ?? '',
            realName: st.realName,
            idCard: st.idCard,
            fundPassword: st.hasFundPassword ? '1' : undefined,
            cards: st.cards ?? [],
            usdtAddrs: st.usdtAddrs ?? [],
          });
          if (st.tradePerms) {
            (Object.keys(st.tradePerms) as ('CN' | 'HK' | 'US')[]).forEach((m) => {
              const v = st.tradePerms?.[m];
              if (v) setTradePerm(m, v);
            });
          }
        } catch {
          /* 忽略 */
        }
      } catch {
        /* 静默降级 */
      }
    })();

    return () => {
      alive = false;
      api.setUnauthorizedHandler(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/**
 * 保存 token 到本地存储。
 *
 * 登录成功后调用。
 *
 * ⚠️ 同时写入 `api.setRefreshToken` —— 供 `40100` 自动续期。
 */
export async function persistTokens(
  accessToken: string,
  refreshToken?: string,
): Promise<void> {
  const pairs: [string, string][] = [[TOKEN_KEY, accessToken]];
  if (refreshToken) {
    pairs.push([REFRESH_KEY, refreshToken]);
    api.setRefreshToken(refreshToken);
  }
  try {
    await AsyncStorage.multiSet(pairs);
  } catch {
    /* 忽略 */
  }
}

/** 清除本地 token */
export async function clearTokens(): Promise<void> {
  api.setAccessToken(null);
  api.setRefreshToken(null);
  try {
    await AsyncStorage.multiRemove([TOKEN_KEY, REFRESH_KEY]);
  } catch {
    /* 忽略 */
  }
}
