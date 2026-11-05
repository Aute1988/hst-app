/**
 * 全主题批量审计 —— 33 页 × 5 主题（white / gray / gold / dark / platinum）
 *
 * 用法：node scripts/audit-all-themes.mjs [RN URL]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RN_URL = process.argv[2] || 'http://localhost:8081';
const THEMES = ['white', 'gray', 'gold', 'dark', 'platinum'];

function run(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => {
      out += d.toString();
    });
    p.stderr.on('data', (d) => {
      out += d.toString();
    });
    p.on('close', (code) => resolve({ code, out }));
    p.on('error', reject);
  });
}

const summary = [];

for (const theme of THEMES) {
  const t0 = Date.now();
  process.stdout.write(`\n${'='.repeat(60)}\n▶ 主题：${theme}\n${'='.repeat(60)}\n`);
  const { code, out } = await run([
    path.join(ROOT, 'scripts', 'audit-all.mjs'),
    theme,
    RN_URL,
  ]);
  process.stdout.write(out);
  const mins = ((Date.now() - t0) / 60000).toFixed(1);

  const m = out.match(/总计\s*(\d+)\s*页\s*·\s*完全一致\s*(\d+)\s*·\s*有差异\s*(\d+)\s*·\s*失败\s*(\d+)/);
  const file = path.join(ROOT, '.tmp', `audit-all-${theme}.json`);
  let json = null;
  try {
    json = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    /* 报告缺失 */
  }
  summary.push({
    theme,
    exit: code,
    minutes: mins,
    total: m ? Number(m[1]) : null,
    clean: m ? Number(m[2]) : null,
    diff: m ? Number(m[3]) : null,
    failed: m ? Number(m[4]) : null,
    results: json ? json.results.map((r) => ({
      fn: r.fn,
      miss: (r.missing || []).length,
      extra: (r.extra || []).length,
      style: (r.style || []).length,
      pos: (r.position || []).length,
    })) : null,
  });
  console.log(`\n[${theme}] 耗时 ${mins} 分钟，退出码 ${code}`);
}

fs.writeFileSync(path.join(ROOT, '.tmp', 'audit-all-themes.json'), JSON.stringify(summary, null, 2));

console.log(`\n${'#'.repeat(60)}\n# 全主题审计汇总\n${'#'.repeat(60)}`);
console.log('主题'.padEnd(12) + '页数'.padStart(6) + '完全一致'.padStart(10) + '有差异'.padStart(8) + '失败'.padStart(6) + '耗时'.padStart(8));
for (const s of summary) {
  console.log(
    s.theme.padEnd(12) +
    String(s.total ?? '-').padStart(6) +
    String(s.clean ?? '-').padStart(10) +
    String(s.diff ?? '-').padStart(8) +
    String(s.failed ?? '-').padStart(6) +
    (s.minutes + 'm').padStart(8),
  );
}
console.log(`\n报告：.tmp/audit-all-themes.json`);
