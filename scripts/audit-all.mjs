/**
 * 批量页面审计 —— 遍历 `audit-manifest.json` 的全部页面，
 * 逐页跑 `audit-page.mjs`，汇总成一份报告。
 *
 * 用法:
 *   node scripts/audit-all.mjs [主题] [RN URL] [--only=页面名,页面名]
 *
 * 前置：RN Web 已启动（`npx expo start --web --port 8081`）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length).split(',').map((s) => s.trim()) : null;
/** ⚠️ 必须先剔除 `--only=` 参数，否则它会被当成 RN URL（位置参数） */
const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const THEME = positional[0] ?? 'white';
const RN_URL = positional[1] ?? 'http://localhost:8081';

const manifest = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'scripts/audit-manifest.json'), 'utf8'),
);

const entries = Object.entries(manifest).filter(([name]) => !only || only.includes(name));

console.log(`批量审计：${entries.length} 个页面 [${THEME}]\n`);

const results = [];

for (const [name, meta] of entries) {
  /**
   * ⚠️ manifest 的 key 只是**页面标签**，不一定是原型里的函数名。
   *    例如「我的订单」对应原型的 `F.订单`、`F.资金明细` 与 `F.手续费明细` 是两个不同页面。
   *    必须用 meta.fn 指定真实原型函数名。
   */
  const fn = meta.fn ?? name;
  const route = meta.route;
  /**
   * ⚠️ 附加 query —— 部分原型功能页在 RN 侧需要额外参数才能进入正确形态。
   *   例：原型 `F.货币兑换`（独立页，无 seg / 无 fnote）↔ RN `Convert` 路由
   *   需 `?mode=exchange`；原型 `F.资金转换`（seg 三段 + fnote）则是默认形态。
   */
  const extraQuery = meta.query;
  /**
   * ⚠️ 金标页模式 —— 原型 `index.html` 存在**同名函数重复定义**（后者覆盖前者）。
   *   典型：`acRender` 被定义两次（活动版 L1924 + 资产账户版 L2032），
   *   导致 `F.活动()` 实际渲染出**资产账户（银行卡）**内容 —— 原地型自身缺陷。
   *   此时应以独立金标页 `组件/功能页/67_活动中心.html` 为准。
   */
  const goldenPage = meta.goldenPage;
  /**
   * ⚠️ `RN_EXTRA_QUERY` 必须**显式覆盖/清除** ——
   *    `process.env` 里若残留上一个页面的 query（如 `tab=addr`），
   *    会被后续所有页面继承 → 审计的却是另一个页面。
   */
  const childEnv = { ...process.env };
  if (extraQuery) childEnv.RN_EXTRA_QUERY = extraQuery;
  else delete childEnv.RN_EXTRA_QUERY;

  const proc = spawn(
    process.execPath,
    [
      path.join(ROOT, 'scripts/audit-page.mjs'),
      goldenPage ? '--page' : fn,
      route,
      THEME,
      RN_URL,
    ],
    {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...childEnv,
        ...(goldenPage ? { PROTO_PAGE: goldenPage } : {}),
      },
    },
  );
  let out = '';
  proc.stdout.on('data', (d) => {
    out += d.toString();
  });
  proc.stderr.on('data', () => {});
  await new Promise((res) => proc.on('close', res));

  /**
   * ⚠️ 报告文件名必须与 `audit-page.mjs` 写入的一致。
   *   金标页模式下 `audit-page.mjs` 用 `--page_<金标页文件名>` 作为 key。
   */
  const reportKey = goldenPage ? `--page_${goldenPage}` : fn;
  const safe = String(reportKey).replace(/[\\/:*?"<>|]/g, '_');
  const jsonPath = path.join(ROOT, '.tmp', `audit-${safe}-${THEME}.json`);
  let rep = null;
  try {
    rep = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  } catch {
    /* 审计脚本异常 */
  }

  if (!rep) {
    results.push({ fn, route, error: out.slice(-400) || 'no report' });
    console.log(`❌ ${fn} → ${route}：审计脚本失败`);
    console.log(
      out
        .split('\n')
        .slice(-6)
        .map((l) => '      ' + l)
        .join('\n'),
    );
    continue;
  }

  const issues =
    rep.missing.length + rep.extra.length + rep.styleDiffs.length +
    rep.posDiffs.length + rep.boxDiffs.length + rep.boxMissing.length + rep.boxExtra.length;
  results.push({
    fn,
    route,
    protoTexts: rep.protoTexts,
    rnTexts: rep.rnTexts,
    protoBoxes: rep.protoBoxes,
    rnBoxes: rep.rnBoxes,
    missing: rep.missing,
    extra: rep.extra,
    styleDiffs: rep.styleDiffs,
    posDiffs: rep.posDiffs,
    boxDiffs: rep.boxDiffs,
    boxMissing: rep.boxMissing,
    boxExtra: rep.boxExtra,
  });

  const flag = issues === 0 ? '✅' : '⚠️ ';
  console.log(
    `${flag} ${fn} → ${route}：缺 ${rep.missing.length} · 多 ${rep.extra.length} · 样式 ${rep.styleDiffs.length} · 位置 ${rep.posDiffs.length} · 盒 ${rep.boxDiffs.length + rep.boxMissing.length + rep.boxExtra.length}`,
  );
  if (issues) {
    for (const m of rep.missing.slice(0, 5)) console.log(`      【缺】"${m.text}"`);
    for (const e of rep.extra.slice(0, 5)) console.log(`      【多】"${e.text}"`);
    for (const s of rep.styleDiffs.slice(0, 5)) {
      console.log(`      【样式】"${s.text}" ${s.diffs.map((d) => `${d.k}:${d.p}≠${d.r}`).join(' ')}`);
    }
    for (const s of rep.posDiffs.slice(0, 5)) {
      console.log(`      【位置】"${s.text}" 原型(${s.p.x},${s.p.y}) RN(${s.r.x},${s.r.y})`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * 汇总
 * ------------------------------------------------------------------ */
const clean = results.filter(
  (r) =>
    !r.error &&
    r.missing.length + r.extra.length + r.styleDiffs.length +
      r.posDiffs.length + r.boxDiffs.length + r.boxMissing.length + r.boxExtra.length === 0,
);
const failed = results.filter((r) => r.error);

const out = {
  theme: THEME,
  total: results.length,
  clean: clean.length,
  failed: failed.length,
  results,
};
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
fs.writeFileSync(
  path.join(ROOT, '.tmp', `audit-all-${THEME}.json`),
  JSON.stringify(out, null, 1),
  'utf8',
);

console.log('\n================ 汇总 ================');
console.log(
  `总计 ${out.total} 页 · 完全一致 ${out.clean} 页 · 有差异 ${out.total - out.clean - out.failed} 页 · 失败 ${out.failed} 页`,
);
console.log(`报告：.tmp/audit-all-${THEME}.json`);
