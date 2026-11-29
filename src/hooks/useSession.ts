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
          /**
           * ⚠️ **2026-11-14** —— 统一走 `syncAccountStatus()`，
           *   与「登录后」的口径**完全一致**（此前两处各写一份，容易走偏）。
           *
           * ⚠️ **不能用后端 `openStep` 覆盖本地进度** —— 实测：
           * ```
           * 提交实名认证后 GET /account/status:
           *   identitySubmitted: true
           *   auditStatus: "pending"
           *   openStep: 0          ← ⚠️ 后端没有推进！
           * ```
           * ⇒ 若直接用 `st.openStep` 覆盖，App 重启后用户被**打回第 0 步**，
           *   再次提交实名 ⇒ 后端返 `40302 实名认证资料审核中，请勿重复提交`
           *   ⇒ **用户卡死在开户第一步**。
           */
          await syncAccountStatus();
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

/* ------------------------------------------------------------------ *
 * 账户状态同步（登录后 / 启动时共用）
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **2026-11-14 用户反馈：「实名过的账号，登录之后又要实名，又显示没开户」**
 *
 * ## 根因（已实测确认）
 *
 * 1. `POST /auth/login/password` **只返回 `user`**，**不返回账户状态**；
 * 2. `AuthScreen` 登录成功后只调 `setUser(...)`，**没有拉 `GET /account/status`**
 *    ⇒ 本地 `account.opened` / `account.openStep` 仍停留在**上一次退出登录时的值**；
 * 3. `store.logout()` 会把 `account.opened` 强制置 `false`、`openStep` 置 `0`
 *    （因为「开户绑定账户，退出即回到未开户」是产品需求）；
 *    ⇒ **退出登录后再登录**，本地状态永远是「未开户 · 第 0 步（实名认证）」。
 *
 * ⇒ 用户看到：明明实名过、明明有卡，却提示要重新实名、显示未开户；
 *    而后端此时会返 `40302 实名认证资料审核中，请勿重复提交` ⇒ **死循环**。
 *
 * ## 后端实测证据（2026-11-14）
 *
 * ```
 * 注册 → POST /account/identity → code:0
 * GET /account/status:
 *   identitySubmitted: true   ← 后端记得
 *   auditStatus: "pending"
 *   openStep: 0                ← ⚠️ 后端没推进 open_step（审核通过才推进）
 * 退出 → 重新登录 → GET /account/status:
 *   identitySubmitted: true   ← 后端仍然记得
 *   openStep: 0
 * ```
 *
 * ## 修复
 *
 * **登录成功后必须立即拉一次 `GET /account/status`**，并按与 `useSessionBootstrap`
 * 相同的口径**自行推导**步骤（不能用后端 `openStep`，它审核通过前一直是 0）。
 */
export async function syncAccountStatus(): Promise<void> {
  try {
    const st = await api.account.fetchAccountStatus();
    if (!st) return;
    /**
     * ⚠️ **不能用后端 `openStep` 直接覆盖** ——
     *   后端 `open_step` 只有在**实名审核通过**后才推进（`SmrzAuditService::recalcStep`），
     *   审核中一直是 `0` ⇒ 直接覆盖会把用户打回第 0 步（重新实名）⇒ 撞 `40302` 死循环。
     *
     * ⇒ 自行推导（口径与 `useSessionBootstrap` 一致）：
     *   已开户 → 3；有银行卡 → 2；已提交实名 → 1；否则用后端 `openStep` 兜底。
     */
    const derivedStep = st.opened
      ? 3
      : (st.cards?.length ?? 0) > 0
        ? 2
        : st.identitySubmitted
          ? 1
          : (st.openStep ?? 0);
    useAppStore.getState().setAccount({
      opened: !!st.opened,
      openStep: derivedStep,
      /**
       * ⚠️ **2026-11-14** —— 后端 `accountType` 默认值是 **`'comprehensive'`**
       *   （`AccountOpen::of()` 建记录时写死），而前端只认 `cn` / `hk` / `us`。
       *
       *   ⇒ 若直接透传，开户页「开户市场」下拉会显示 `comprehensive`，
       *     且 `POST /account/identity` 会被后端拒绝
       *     （`40001 账户类型不正确，仅支持 cn / hk / us`）。
       *
       * ⇒ 统一归一化：`comprehensive` / 空 / 未知值 ⇒ `undefined`（前端回落 `cn`）。
       */
      accountType:
        st.accountType === 'hk' || st.accountType === 'us' ? st.accountType : 'cn',
      accountNo: st.accountNo ?? '',
      realName: st.realName,
      idCard: st.idCard,
      /** ⚠️ **2026-11-14** —— 实名审核状态（用于显示「审核中」而不是重复要求实名） */
      identitySubmitted: !!st.identitySubmitted,
      auditStatus: st.auditStatus ?? 'none',
      auditRemark: st.auditRemark ?? '',
      /**
       * ⚠️ **2026-11-14 P0** —— 只同步「是否已设置资金密码」的**布尔标志**，
       *   **不再**把密码写进本地（明文落盘 = 提现密码泄露）。
       */
      hasFundPassword: !!st.hasFundPassword,
      cards: st.cards ?? [],
      usdtAddrs: st.usdtAddrs ?? [],
    });
    if (st.tradePerms) {
      (Object.keys(st.tradePerms) as ('CN' | 'HK' | 'US')[]).forEach((m) => {
        const v = st.tradePerms?.[m];
        if (v) useAppStore.getState().setTradePerm(m, v);
      });
    }
  } catch {
    /* 静默降级 —— 拉不到就保留本地状态 */
  }
}
