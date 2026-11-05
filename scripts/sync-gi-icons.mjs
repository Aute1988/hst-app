/**
 * 把原型运行期 GI 图标表（`index.html` 的 `GI` 注册表）同步为 `图标/功能图标/*.svg`。
 *
 * 为什么需要：
 *   仓库里的 `图标/功能图标/*.svg` 是**早期快照**，与原型运行期的 `GI` 不一致，
 *   例如 `我的新股` / `交易大厅` 仍是「银行房子」，而原型运行期是「三柱 + 向上箭头」。
 *   本脚本以运行期值为准，覆盖同步。
 *
 * 语义色（.a1/.a2/.w/.ring/.sw/.s/.sa1/.sa2）保留为类，
 * 由 `scripts/convert-svg-icons.mjs` 映射为主题感知色。
 *
 * 用法: node scripts/sync-gi-icons.mjs [.tmp-gi-extract.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2] ?? path.join(ROOT, '.tmp-gi-extract.json');
const OUT_DIR = path.join(ROOT, '图标', '功能图标');

/** 原型 `.ic2` 的类语义（`样式/components.css` L768-779） */
const IC2_STYLE = `<style>.ic2{color:#14171F}.a1{fill:#F4511E}.a2{fill:#0B7A4B}.w{fill:#fff}.ring{stroke:#fff;stroke-width:1.8}.s{fill:none;stroke:#14171F;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}.sw{fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.sa1{fill:none;stroke:#F4511E;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}.sa2{fill:none;stroke:#0B7A4B;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}text{font-family:-apple-system,"PingFang SC","Microsoft YaHei",Arial,sans-serif}</style>`;

const gi = JSON.parse(fs.readFileSync(SRC, 'utf8'));

/** 已经是 `.ic2` 的保持原样；非 `.ic2` 的（老式线性图标）也按原样同步 */
function toFile(svg) {
  const isIc2 = /class="ic2"/.test(svg);
  const body = svg;
  const style = isIc2 ? IC2_STYLE : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n${body.replace(/<svg([^>]*)>/, `<svg$1>${style}`)}\n`;
}

const written = [];
for (const [name, svg] of Object.entries(gi)) {
  const file = path.join(OUT_DIR, `${name}.svg`);
  if (!fs.existsSync(file)) continue; // 只覆盖已有文件，不新增目录外的图标
  const next = toFile(svg);
  const prev = fs.readFileSync(file, 'utf8');
  if (prev !== next) {
    fs.writeFileSync(file, next, 'utf8');
    written.push(name);
  }
}
console.log(`同步 ${written.length} 个图标：${written.join('、')}`);
