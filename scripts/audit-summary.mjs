/**
 * 汇总 `.tmp/audit-*-<主题>.json` 的审计结果（简短输出）。
 * 用法: node scripts/audit-summary.mjs [主题]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THEME = process.argv[2] ?? 'white';
const dir = path.join(ROOT, '.tmp');

if (!fs.existsSync(dir)) {
  console.log('无 .tmp 目录');
  process.exit(0);
}

const rows = [];
for (const f of fs.readdirSync(dir)) {
  const m = f.match(/^audit-(.+)-(.+)\.json$/);
  if (!m || m[2] !== THEME) continue;
  if (f.startsWith('audit-all-')) continue;
  let d;
  try {
    d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  } catch {
    continue;
  }
  if (!d.protoTexts) continue;
  const issues =
    d.missing.length + d.extra.length + d.styleDiffs.length +
    d.posDiffs.length + d.boxDiffs.length + d.boxMissing.length + d.boxExtra.length;
  rows.push({
    fn: d.fn,
    route: d.route,
    t: `${d.protoTexts}/${d.rnTexts}`,
    b: `${d.protoBoxes}/${d.rnBoxes}`,
    missing: d.missing.length,
    extra: d.extra.length,
    style: d.styleDiffs.length,
    pos: d.posDiffs.length,
    box: d.boxDiffs.length + d.boxMissing.length + d.boxExtra.length,
    issues,
  });
}

rows.sort((a, b) => b.issues - a.issues);
console.log(`主题：${THEME}   共 ${rows.length} 页\n`);
console.log('页面'.padEnd(14) + '文本(原型/RN)'.padEnd(18) + '盒'.padEnd(12) + '缺 多 样式 位置 盒');
for (const r of rows) {
  const flag = r.issues === 0 ? 'OK  ' : 'DIFF';
  console.log(
    `${flag} ${r.fn}`.padEnd(19) +
      r.t.padEnd(18) + r.b.padEnd(12) +
      `${r.missing} ${r.extra} ${r.style} ${r.pos} ${r.box}`,
  );
}
const clean = rows.filter((r) => r.issues === 0).length;
console.log(`\n完全一致 ${clean}/${rows.length}`);
