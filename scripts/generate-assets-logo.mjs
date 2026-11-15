#!/usr/bin/env node
/**
 * 用工作区的品牌 SVG（`华盛通_logo.svg`）生成 App 图标资源。
 *
 * ⚠️ **2026-11-15 用户需求** —— 「logo 在工作区的 SVG 文件」⇒
 *    之前的图标是 `scripts/generate-assets.mjs` 里写死的另一个 SVG（橙红 V 形），
 *    与品牌 SVG（渐变圆角 + 白鸟 + 红色折线）**不是同一个**。
 *    ⇒ 现在统一从 `华盛通_logo.svg` 生成。
 *
 * ## 各平台要求
 *
 * - **icon.png**（iOS / Android 旧图标）：必须**不透明**，系统会自己套圆角遮罩
 *   ⇒ 品牌渐变**铺满整张画布**，logo 叠在上面。
 * - **adaptive-icon.png**（Android 自适应图标前景）：系统按 ~66% 圆形遮罩裁切
 *   ⇒ 背景**铺满**（不能露白边），图形缩到 **62%** 居中（安全区）。
 * - **splash.png**：启动图，hero 渐变 + 居中 logo 徽标。
 * - **favicon.png**：64×64 Web 图标。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets');
const LOGO_SVG = path.join(ROOT, '华盛通_logo.svg');

fs.mkdirSync(OUT, { recursive: true });

if (!fs.existsSync(LOGO_SVG)) {
  console.error(`❌ 找不到品牌 SVG：${LOGO_SVG}`);
  process.exit(1);
}

const logoRaw = fs.readFileSync(LOGO_SVG, 'utf8');
const logoBuf = Buffer.from(logoRaw);

/** 品牌渐变（与 logo SVG 一致） */
const BG_GRAD = `
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
  <stop stop-color="#ff6418"/><stop offset=".28" stop-color="#ff101d"/>
  <stop offset=".72" stop-color="#ed0037"/><stop offset="1" stop-color="#b900b8"/>
</linearGradient>`;

/**
 * 拆出 logo 里的「图形层」（白鸟 + 红色折线 + 高光描边），去掉背景圆角矩形。
 * ⚠️ 背景矩形在自适应图标里会导致「双圆角」，所以这里剔除。
 */
function logoArtPaths() {
  const inner = logoRaw
    .replace(/<\?xml[^>]*\?>/, '')
    .replace(/<svg[^>]*>/, '')
    .replace(/<\/svg>/, '');
  // 去掉两个背景 rect（bg 渐变 + gloss 叠加）
  return inner
    .replace(/<rect[^>]*fill="url\(#bg\)"[^>]*\/>/, '')
    .replace(/<rect[^>]*fill="url\(#gloss\)"[^>]*\/>/, '');
}

/** 品牌图形层（透明底），可嵌入任意 SVG */
function artGroup(scale = 1) {
  return `
<g transform="translate(512 512) scale(${scale}) translate(-512 -512)">
  ${logoArtPaths()}
</g>`;
}

/** 铺满整张画布的品牌渐变底 */
const BG_FULL = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>${BG_GRAD}</defs>
  <rect x="0" y="0" width="1024" height="1024" fill="url(#bg)"/>
</svg>`;

/** 应用图标：铺满渐变 + 品牌图形（88%，主体居中偏上） */
const ICON_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>${BG_GRAD}</defs>
  <rect x="0" y="0" width="1024" height="1024" fill="url(#bg)"/>
  ${artGroup(0.88)}
</svg>`;

/** Android 自适应图标前景：铺满渐变 + 图形缩到 62%（安全区） */
const ADAPTIVE_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>${BG_GRAD}</defs>
  <rect x="0" y="0" width="1024" height="1024" fill="url(#bg)"/>
  ${artGroup(0.62)}
</svg>`;

/** 启动图：hero 渐变 + 居中 logo 徽标（保留圆角方形，视觉上是「徽标」） */
const SPLASH_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="1284" height="2778" viewBox="0 0 1284 2778">
  <defs>
    <linearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0A1F5C"/>
      <stop offset="0.55" stop-color="#1546C8"/>
      <stop offset="1" stop-color="#36A8FF"/>
    </linearGradient>
  </defs>
  <rect width="1284" height="2778" fill="#FFFFFF"/>
  <rect width="1284" height="1860" fill="url(#hero)"/>
  <circle cx="642" cy="880" r="300" fill="#FFFFFF" opacity="0.08"/>
  <g transform="translate(642 880) scale(0.56) translate(-512 -512)">
    <rect x="48" y="48" width="928" height="928" rx="218" fill="#ff5a1f"/>
    ${logoArtPaths()}
  </g>
  <text x="642" y="1420" font-family="PingFang SC, Microsoft YaHei, sans-serif"
        font-size="96" font-weight="800" fill="#FFFFFF" text-anchor="middle" letter-spacing="8">华盛通</text>
  <text x="642" y="1510" font-family="PingFang SC, Microsoft YaHei, sans-serif"
        font-size="44" fill="#FFFFFF" opacity="0.88" text-anchor="middle" letter-spacing="6">投资全球 · 一站掌握</text>
</svg>`;

async function main() {
  // 1) 应用图标（不透明，铺满）
  await sharp(Buffer.from(ICON_SVG), { density: 384 })
    .resize(1024, 1024)
    .png()
    .toFile(path.join(OUT, 'icon.png'));
  console.log('  ok  icon.png (1024x1024, opaque)');

  // 2) Android 自适应图标前景
  await sharp(Buffer.from(ADAPTIVE_SVG), { density: 384 })
    .resize(1024, 1024)
    .png()
    .toFile(path.join(OUT, 'adaptive-icon.png'));
  console.log('  ok  adaptive-icon.png (1024x1024)');

  // 3) 启动图
  await sharp(Buffer.from(SPLASH_SVG), { density: 192 })
    .resize(1284, 2778)
    .png()
    .toFile(path.join(OUT, 'splash.png'));
  console.log('  ok  splash.png (1284x2778)');

  // 4) favicon
  await sharp(Buffer.from(ICON_SVG), { density: 384 })
    .resize(64, 64)
    .png()
    .toFile(path.join(OUT, 'favicon.png'));
  console.log('  ok  favicon.png (64x64)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
