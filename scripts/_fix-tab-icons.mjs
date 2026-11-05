/**
 * 定点修复：底部导航 5 个 tab 图标的主填充色。
 *
 * 原型 `20261102.html`：
 *   L439  `.tb.on [fill="#2A2A2E"]{fill:var(--ac)}`
 *   L255  `.tb{ ... color:#888 }`
 *   L257  `.tb.on{ color:var(--t1); font-weight:500 }` → 最终态被 L438 `.tb.on{color:var(--ac)}` 覆盖
 *   L451  `#app[data-theme=dark] .tb{ color:#6B7891 }`
 *
 * 结论：
 *   - **选中**图标主填充 → 主题强调色 `--ac`（故 SVG 里必须是 `currentColor`，才能被 RN 的 `color` prop 驱动）
 *   - **未选中**图标主填充 → 字面量 `#CFCFD4`（原型就是写死的，不随 `.tb` 的 color 变化）
 *   - 文字色：选中 `--ac`；未选中 `#888`（暗夜 `#6B7891`）
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.join(process.cwd(), '图标', '底部导航');
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.svg'))) {
  const p = path.join(DIR, f);
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  if (f.includes('未选中')) {
    // 未选中：还原为原型字面量 #CFCFD4
    s = s.replace(/fill="currentColor"/g, 'fill="#CFCFD4"');
    s = s.replace(/stroke="currentColor"/g, 'stroke="#CFCFD4"');
  } else {
    // 选中：主填充走 currentColor（RN 传 colors.ac）；描边同理
    s = s.replace(/fill="#2A2A2E"/g, 'fill="currentColor"');
    s = s.replace(/stroke="#2A2A2E"/g, 'stroke="currentColor"');
  }
  if (s !== before) {
    fs.writeFileSync(p, s, 'utf8');
    console.log('patched', f);
  }
}
