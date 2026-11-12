/**
 * 用**真实当前时间**验证交易状态文案（临时脚本，用完即删）
 */
import { getMarketSession, marketStatusText } from '../src/utils/marketSession';

const now = new Date();
const p = (n: number) => String(n).padStart(2, '0');

console.log('设备本地时间:', now.toString());
console.log('UTC 时间    :', now.toISOString());
console.log('');

for (const m of ['CN', 'HK', 'US'] as const) {
  const st = getMarketSession(m, now);
  console.log(
    `${m}  open=${String(st.open).padEnd(5)} label=「${st.label}」  文案=「${marketStatusText(m, 'live', now)}」`,
  );
}

console.log('');
console.log('=== 全天扫描（今天 00:00 - 24:00，每 30 分钟）===');
for (const m of ['CN', 'HK', 'US'] as const) {
  const marks: string[] = [];
  for (let h = 0; h < 24; h += 0.5) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(h), (h % 1) * 60);
    const st = getMarketSession(m, d);
    if (marks.length === 0 || marks[marks.length - 1].label !== st.label) {
      marks.push({ label: st.label, at: `${p(Math.floor(h))}:${p((h % 1) * 60)}` });
    }
  }
  console.log(`${m}: ${marks.map((x) => `${x.at}→${x.label}`).join('  ')}`);
}
