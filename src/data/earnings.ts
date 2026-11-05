/**
 * 财报日历 / 财报前瞻数据
 *
 * 来源：原型 `组件/市场/13_港股·财报日历.html`、`组件/资讯/22_财报前瞻卡.html`
 */
import { 谷歌, 微软 } from '../icons/generated';
import { withMock } from '../utils/mock';
import { MOCK_EARNINGS_LIST } from './mockData';

export interface EarningsItem {
  /** 代码 */
  code: string;
  /** 名称 */
  name: string;
  /** 发布时间描述 */
  when: string;
  /** 预估营收增速 */
  rev: number;
  /** 预估净利润增速 */
  profit: number;
  /** 前瞻标题（仅头部那条） */
  preview?: string;
  /** Logo 组件 */
  logo?: React.ComponentType<{ size?: number; color?: string }>;
  /** Logo 文本（无图标时用） */
  logoText?: string;
}

/** 财报前瞻（头部大卡） */
export const EARNINGS_PREVIEW: EarningsItem = {
  code: 'GOOGL',
  name: '谷歌A',
  when: '10-28 盘后发布',
  rev: 24.92,
  profit: 6.73,
  preview: '华尔街预计谷歌Q3营收增逾20%！AI资本开支及回报成焦点？',
  logo: 谷歌,
};

/** 财报日历列表 */
export const EARNINGS_LIST: EarningsItem[] = withMock<EarningsItem>(
  MOCK_EARNINGS_LIST as EarningsItem[],
  [
  EARNINGS_PREVIEW,
  {
    code: 'MSFT',
    name: '微软',
    when: '10-28 盘后发布',
    rev: 16.8,
    profit: 26.38,
    logo: 微软,
  },
  {
    code: 'KLAC',
    name: '科磊',
    when: '10-28 盘后发布',
    rev: 25.81,
    profit: 36.36,
    logoText: 'KLA',
  },
]);
