/**
 * Mock 数据开关 —— 控制「额外的演示数据」是否参与渲染。
 *
 * ## 为什么需要
 *
 * 用户需求：「给所有需要有数据的页面都加点 mock 数据，我好比对做的是否正确。」
 *
 * 加 mock 数据会让页面内容更饱满、更容易肉眼比对；
 * 但**原型比对审计**要求与原型 **1:1**（多出的文本会被计为「RN 有、原型无」的差异），
 * 故需要一个开关在两种场景间切换：
 *
 * - **默认（开发 / 演示 / 人工比对）** → `mock=1`，mock 数据**参与渲染**；
 * - **审计（`?audit=1`）** → mock 数据**不参与渲染**，保持与原型 1:1 基线。
 *
 * ## 用法
 *
 * ```ts
 * import { withMock } from '../utils/mock';
 *
 * const rows = withMock(MOCK_EXTRA_ROWS, BASE_ROWS);   // 审计时只返回 BASE_ROWS
 * ```
 *
 * 或直接在数组定义处：
 *
 * ```ts
 * export const ALL = [...BASE, ...(mockEnabled() ? MOCK : [])];
 * ```
 */

/**
 * 读取 URL 上的 mock 开关（`?mock=0` 关闭，`?mock=1` 打开）
 *
 * ⚠️ **默认 `false`** —— mock 数据只在**显式**要求时才参与渲染
 *    （见下方 `mockEnabled` 的说明）。
 */
function readMockFromUrl(): boolean {
  try {
    if (typeof location !== 'undefined') {
      const q = new URLSearchParams(location.search);
      const v = q.get('mock');
      if (v === '0' || v === 'false') return false;
      if (v === '1' || v === 'true') return true;
    }
  } catch {
    /* 非 Web 环境 */
  }
  return false;
}

/**
 * mock 数据是否启用。
 *
 * ⚠️ 审计模式（`?audit=1`）下**强制关闭**，
 *    保证「原型 ↔ RN」比对始终以 1:1 基线为准。
 *
 * ⚠️ **2026-11-12 改为「默认关闭」**。
 *
 *    之前默认开启 ⇒ `src/data/mockData.ts` 里 12 只**后端不存在的假标的**
 *    （工商银行 / 中信证券 / 格力电器 / 伊利股份 / 海康威视 / 中国中免 /
 *      东方财富 / 中国移动 / 中国神华 / 安踏体育 / 小米集团-W / 比亚迪）
 *    会泄漏到市场页 / 交易大厅 / 榜单 / 自选 / 我的资产 等 6 个页面，
 *    用户看到的不是后端真实数据。
 *
 *    ⇒ 默认**关闭**（纯后端数据）；需要演示数据时显式加 `?mock=1`。
 */
export const mockEnabled: boolean = (() => {
  try {
    if (typeof location !== 'undefined') {
      /**
       * ⚠️ 必须**先判 audit**：审计模式要「强制关闭」，
       *    不能被 `?mock=1` 覆盖（否则审计基线失真）。
       */
      if (/[?&]audit=1/.test(location.search)) return false;
    }
  } catch {
    /* 非 Web 环境 */
  }
  return readMockFromUrl();
})();

/**
 * 按开关挑选数据。
 *
 * @param mockRows 仅在 mock 开启时追加的数据
 * @param baseRows 始终保留的基础数据
 */
export function withMock<T>(mockRows: readonly T[], baseRows: readonly T[]): T[] {
  return mockEnabled ? [...baseRows, ...mockRows] : [...baseRows];
}