/**
 * 交易时段判断的定点自测（临时脚本，用完即删）
 */
import { getMarketSession, marketStatusText } from '../src/utils/marketSession';

/** 构造本地时区的 Date */
function mk(y: number, m: number, d: number, hh: number, mm: number) {
  return new Date(y, m - 1, d, hh, mm, 0);
}

const cases: Array<[string, Date, 'CN' | 'HK' | 'US', string]> = [
  // A 股
  ['CN 周一 10:00 交易中', mk(2026, 11, 16, 10, 0), 'CN', '交易中'],
  ['CN 周一 12:00 午休', mk(2026, 11, 16, 12, 0), 'CN', '午间休市'],
  ['CN 周一 14:00 交易中', mk(2026, 11, 16, 14, 0), 'CN', '交易中'],
  ['CN 周一 15:30 已收盘', mk(2026, 11, 16, 15, 30), 'CN', '已收盘'],
  ['CN 周一 08:00 未开盘', mk(2026, 11, 16, 8, 0), 'CN', '未开盘'],
  ['CN 周六 10:00 休市', mk(2026, 11, 14, 10, 0), 'CN', '休市'],
  ['CN 周日 10:00 休市', mk(2026, 11, 15, 10, 0), 'CN', '休市'],
  ['CN 国庆 10:00 休市', mk(2026, 10, 1, 10, 0), 'CN', '休市'],
  ['CN 春节 2/17 休市', mk(2026, 2, 17, 10, 0), 'CN', '休市'],
  ['CN 2027元旦休市', mk(2027, 1, 1, 10, 0), 'CN', '休市'],
  // 港股
  ['HK 周一 10:00 交易中', mk(2026, 11, 16, 10, 0), 'HK', '交易中'],
  ['HK 周一 12:30 午休', mk(2026, 11, 16, 12, 30), 'HK', '午间休市'],
  ['HK 周一 15:00 交易中', mk(2026, 11, 16, 15, 0), 'HK', '交易中'],
  ['HK 周一 16:30 已收盘', mk(2026, 11, 16, 16, 30), 'HK', '已收盘'],
  // 美股（北京 22:00 = 美东 09:00 夏令时，未开盘）
  ['US 北京 22:00 未开盘', mk(2026, 11, 16, 22, 0), 'US', '未开盘'],
  ['US 北京 23:00 交易中', mk(2026, 11, 16, 23, 0), 'US', '交易中'],
  ['US 北京 03:00 交易中', mk(2026, 11, 17, 3, 0), 'US', '交易中'],
  ['US 北京 05:00 已收盘', mk(2026, 11, 17, 5, 0), 'US', '已收盘'],
  ['US 北京 12:00 休市', mk(2026, 11, 16, 12, 0), 'US', '休市'],
];

let pass = 0;
let fail = 0;
for (const [name, d, mkt, expect] of cases) {
  const got = getMarketSession(mkt, d).label;
  const ok = got === expect;
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '✅' : '❌'} ${name}  →  期望「${expect}」实际「${got}」`);
}

console.log(`\n文案示例：`);
console.log(`  CN 交易中 → ${marketStatusText('CN', '11-16 10:00:00', mk(2026, 11, 16, 10, 0))}`);
console.log(`  CN 收盘   → ${marketStatusText('CN', '11-16 15:30:00', mk(2026, 11, 16, 15, 30))}`);
console.log(`  US 交易中 → ${marketStatusText('US', '11-16 23:00:00', mk(2026, 11, 16, 23, 0))}`);

console.log(`\n通过 ${pass} / ${pass + fail}`);
process.exit(fail ? 1 : 0);
